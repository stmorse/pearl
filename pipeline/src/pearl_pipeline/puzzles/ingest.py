"""Load a folder of puzzle files into the working database, incrementally.

A file whose size and timestamp have not changed is skipped without being
opened; if they have, its content hash decides. Parsing runs on all cores, and
one process writes. The whole run is a single transaction.
"""

import hashlib
import json
import os
import sqlite3
from collections import Counter
from collections.abc import Iterable, Iterator
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path

from .db import MODERN_SINCE, PARSER_VERSION, WEEKDAYS, get_meta, set_meta
from .parse import Puzzle, parse

# Below this many files, starting worker processes costs more than it saves.
_PARALLEL_THRESHOLD = 200


@dataclass(frozen=True)
class Candidate:
    """A file that may need reading. `known_sha256` is what we last stored for it."""

    path: Path
    size: int
    mtime_ns: int
    known_sha256: str | None


@dataclass(frozen=True)
class Outcome:
    candidate: Candidate
    sha256: str | None = None
    puzzle: Puzzle | None = None
    error: str | None = None


@dataclass
class Report:
    added: int = 0
    updated: int = 0
    unchanged: int = 0
    missing: list[str] = field(default_factory=list)  # in the database, gone from disk
    pruned: int = 0
    failed: list[tuple[str, str]] = field(default_factory=list)
    anomalies: Counter = field(default_factory=Counter)

    @property
    def changed(self) -> bool:
        return bool(self.added or self.updated or self.pruned)


def _read(candidate: Candidate) -> Outcome:
    try:
        raw = candidate.path.read_bytes()
        sha256 = hashlib.sha256(raw).hexdigest()
        if sha256 == candidate.known_sha256:
            return Outcome(candidate, sha256)
        return Outcome(candidate, sha256, parse(raw, key=candidate.path.stem))
    except Exception as error:  # one bad file must not stop the run
        return Outcome(candidate, error=f"{type(error).__name__}: {error}")


def _read_all(candidates: list[Candidate], jobs: int | None) -> Iterator[Outcome]:
    if jobs == 1 or len(candidates) < _PARALLEL_THRESHOLD:
        yield from map(_read, candidates)
        return
    with ProcessPoolExecutor(jobs) as pool:
        yield from pool.map(_read, candidates, chunksize=32)


class _Interner:
    """Get-or-create ids for a table of distinct values, remembering what it has seen."""

    def __init__(self, db: sqlite3.Connection, table: str, key: tuple[str, ...], rest=()):
        columns = (*key, *rest)
        self._db = db
        self._width = len(key)
        self._select = f"SELECT id FROM {table} WHERE " + " AND ".join(f"{k} = ?" for k in key)
        self._insert = (
            f"INSERT INTO {table} ({', '.join(columns)}) VALUES ({', '.join('?' * len(columns))})"
        )
        self._seen: dict[tuple, int] = {}

    def id(self, *values) -> int:
        key = values[: self._width]
        if (known := self._seen.get(key)) is not None:
            return known
        row = self._db.execute(self._select, key).fetchone()
        found = row[0] if row else self._db.execute(self._insert, values).lastrowid
        self._seen[key] = found
        return found


class _Writer:
    def __init__(self, db: sqlite3.Connection):
        self._db = db
        self._constructors = _Interner(db, "constructors", ("name",))
        self._clues = _Interner(db, "clues", ("text", "formatted"))
        self._answers = _Interner(db, "answers", ("answer",), ("letters", "plain"))

    def write(self, p: Puzzle) -> int:
        """Store a puzzle, replacing any earlier version of it. Returns its id."""
        db = self._db
        db.execute("DELETE FROM puzzles WHERE outlet = ? AND key = ?", (p.outlet, p.key))
        puzzle_id = db.execute(
            """INSERT INTO puzzles (outlet, key, date, weekday, width, height, title, byline,
                   editor, notes, grid, has_rebus, has_circles, has_shading, has_overlay)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (p.outlet, p.key, p.date, p.weekday, p.width, p.height, p.title, p.byline)
            + (p.editor, p.notes, p.grid, p.has_rebus, p.has_circles, p.has_shading, p.has_overlay),
        ).lastrowid
        db.executemany(
            "INSERT INTO puzzle_constructors VALUES (?, ?, ?)",
            [(puzzle_id, i, self._constructors.id(name)) for i, name in enumerate(p.constructors)],
        )
        db.executemany(
            "INSERT INTO entries VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [
                (puzzle_id, seq, e.direction, e.number, e.start, e.length)
                + (json.dumps(e.cells) if e.cells else None,)
                + (self._answers.id(e.answer, e.letters, e.plain),)
                + (self._clues.id(e.clue, e.formatted) if e.clue else None,)
                for seq, e in enumerate(p.entries)
            ],
        )
        db.executemany(
            "INSERT INTO cell_extras VALUES (?, ?, ?, ?, ?)",
            [
                (puzzle_id, x.cell, x.answer)
                + (json.dumps(x.alternates, ensure_ascii=False) if x.alternates else None, x.mark)
                for x in p.extras
            ],
        )
        db.executemany(
            "INSERT INTO entry_links VALUES (?, ?, ?)",
            [(puzzle_id, seq, to_seq) for seq, to_seq in p.links],
        )
        return puzzle_id


def ingest(
    db: sqlite3.Connection,
    archive: Path,
    *,
    force: bool = False,
    prune: bool = False,
    jobs: int | None = None,
) -> Report:
    """Bring the database up to date with the `*.json` files in `archive`.

    `prune` drops puzzles whose file has disappeared; without it they are kept
    and reported, so an incomplete archive folder never empties the database.
    """
    on_disk = {path.name: path for path in sorted(archive.glob("*.json"))}
    if not on_disk:
        raise FileNotFoundError(f"no puzzle files in {archive}")
    if get_meta(db, "parser_version") != str(PARSER_VERSION):
        force = True

    known = {
        path: (size, mtime_ns, sha256)
        for path, size, mtime_ns, sha256 in db.execute(
            "SELECT path, size, mtime_ns, sha256 FROM files"
        )
    }
    report = Report(missing=sorted(known.keys() - on_disk.keys()))

    candidates = []
    for name, path in on_disk.items():
        stat = path.stat()
        size, mtime_ns, sha256 = known.get(name, (None, None, None))
        if not force and (size, mtime_ns) == (stat.st_size, stat.st_mtime_ns):
            report.unchanged += 1
            continue
        candidates.append(
            Candidate(path, stat.st_size, stat.st_mtime_ns, None if force else sha256)
        )

    db.execute("BEGIN IMMEDIATE")
    try:
        _store(db, _read_all(candidates, jobs), known.keys(), report)
        if prune:
            for name in report.missing:
                db.execute(
                    "DELETE FROM puzzles WHERE id = (SELECT puzzle_id FROM files WHERE path = ?)",
                    (name,),
                )
                db.execute("DELETE FROM anomalies WHERE path = ?", (name,))
            report.pruned, report.missing = len(report.missing), []
        if report.changed:
            _drop_orphans(db)
            _refresh_usage(db)
            set_meta(db, "updated_at", datetime.now(UTC).isoformat(timespec="seconds"))
        # A file that failed under a new parser version keeps its old rows, so
        # only record the new version once every file has been read with it.
        if not report.failed:
            set_meta(db, "parser_version", PARSER_VERSION)
        db.execute("COMMIT")
    except BaseException:
        db.execute("ROLLBACK")
        raise

    report.anomalies.update(dict(db.execute("SELECT kind, count(*) FROM anomalies GROUP BY kind")))
    return report


def _store(
    db: sqlite3.Connection, outcomes: Iterable[Outcome], known: Iterable[str], report: Report
) -> None:
    writer = _Writer(db)
    now = datetime.now(UTC).isoformat(timespec="seconds")
    for outcome in outcomes:
        candidate, name = outcome.candidate, outcome.candidate.path.name
        if outcome.error:
            report.failed.append((name, outcome.error))
            continue
        if outcome.puzzle is None:
            db.execute(
                "UPDATE files SET size = ?, mtime_ns = ? WHERE path = ?",
                (candidate.size, candidate.mtime_ns, name),
            )
            report.unchanged += 1
            continue
        puzzle_id = writer.write(outcome.puzzle)
        db.execute(
            "INSERT OR REPLACE INTO files VALUES (?, ?, ?, ?, ?, ?)",
            (name, candidate.size, candidate.mtime_ns, outcome.sha256, puzzle_id, now),
        )
        db.execute("DELETE FROM anomalies WHERE path = ?", (name,))
        db.executemany(
            "INSERT INTO anomalies VALUES (?, ?, ?)",
            [(name, kind, detail) for kind, detail in outcome.puzzle.anomalies],
        )
        if name in known:
            report.updated += 1
        else:
            report.added += 1


def _drop_orphans(db: sqlite3.Connection) -> None:
    db.execute(
        "DELETE FROM clues WHERE id NOT IN (SELECT clue_id FROM entries WHERE clue_id IS NOT NULL)"
    )
    db.execute("DELETE FROM answers WHERE id NOT IN (SELECT answer_id FROM entries)")
    db.execute(
        "DELETE FROM constructors WHERE id NOT IN (SELECT constructor_id FROM puzzle_constructors)"
    )


def _refresh_usage(db: sqlite3.Connection) -> None:
    by_weekday = ", ".join(f"sum(p.weekday = {i}) AS {day}" for i, day in enumerate(WEEKDAYS))
    copy_weekdays = ", ".join(f"{day} = u.{day}" for day in WEEKDAYS)
    db.execute(
        f"""UPDATE answers SET uses = u.uses, modern_uses = u.modern_uses,
                first_date = u.first_date, last_date = u.last_date, {copy_weekdays}
            FROM (SELECT e.answer_id, count(*) AS uses,
                         sum(p.date >= ?) AS modern_uses,
                         min(p.date) AS first_date, max(p.date) AS last_date, {by_weekday}
                  FROM entries e JOIN puzzles p ON p.id = e.puzzle_id
                  GROUP BY e.answer_id) AS u
            WHERE u.answer_id = answers.id""",
        (MODERN_SINCE,),
    )


def write_anomalies(db: sqlite3.Connection, target: Path) -> int:
    """Write every anomaly as tab-separated text. Returns how many there were."""
    rows = db.execute("SELECT path, kind, detail FROM anomalies ORDER BY kind, path").fetchall()
    partial = target.with_name(target.name + ".part")
    lines = ("\t".join(row) + "\n" for row in [("file", "kind", "detail"), *rows])
    partial.write_text("".join(lines), "utf-8")
    os.replace(partial, target)
    return len(rows)
