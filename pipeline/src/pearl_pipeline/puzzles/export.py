"""What is built from the working database: the puzzle pack and the answer stats."""

import os
import sqlite3
from datetime import UTC, datetime
from pathlib import Path

from .db import MODERN_SINCE, SCHEMA_VERSION, WEEKDAYS, set_meta, sql

# Identifies a pearl puzzle pack in the SQLite file header ("PERL").
PACK_APPLICATION_ID = 0x5045524C

# Parents before children, so foreign keys hold at every step.
_PACK_TABLES = (
    "puzzles",
    "constructors",
    "puzzle_constructors",
    "clues",
    "answers",
    "entries",
    "cell_extras",
    "entry_links",
)

STATS_COLUMNS = ("answer", "uses", "modern_uses", "first_date", "last_date", *WEEKDAYS)


def build_pack(source: Path, target: Path) -> None:
    """Write the puzzle pack: the working database without its bookkeeping, plus
    a full-text index over clues. Contains clue text and grids: never publish it.
    """
    target.parent.mkdir(parents=True, exist_ok=True)
    partial = target.with_name(target.name + ".part")
    partial.unlink(missing_ok=True)

    pack = sqlite3.connect(partial, isolation_level=None)
    try:
        # The file is thrown away if anything fails, so skip crash safety.
        pack.execute("PRAGMA journal_mode = OFF")
        pack.execute("PRAGMA synchronous = OFF")
        pack.execute(f"PRAGMA application_id = {PACK_APPLICATION_ID}")
        pack.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
        pack.executescript(sql("schema.sql"))
        pack.execute("ATTACH ? AS src", (str(source),))
        pack.execute("BEGIN")
        for table in _PACK_TABLES:
            pack.execute(f"INSERT INTO main.{table} SELECT * FROM src.{table}")
        first, last, count = pack.execute(
            "SELECT min(date), max(date), count(*) FROM main.puzzles"
        ).fetchone()
        for key, value in {
            "schema_version": SCHEMA_VERSION,
            "built_at": datetime.now(UTC).isoformat(timespec="seconds"),
            "modern_since": MODERN_SINCE,
            "first_date": first,
            "last_date": last,
            "puzzles": count,
        }.items():
            set_meta(pack, key, value)
        # The index points at `clues` for its text instead of keeping a copy.
        pack.execute(
            """CREATE VIRTUAL TABLE clues_fts USING fts5(
                   text, content = 'clues', content_rowid = 'id',
                   tokenize = 'unicode61 remove_diacritics 2')"""
        )
        pack.execute("INSERT INTO clues_fts (clues_fts) VALUES ('rebuild')")
        pack.execute("INSERT INTO clues_fts (clues_fts) VALUES ('optimize')")
        pack.execute("COMMIT")
        pack.execute("DETACH src")
        pack.execute("ANALYZE")
        pack.execute("VACUUM")
    except BaseException:
        pack.close()
        partial.unlink(missing_ok=True)
        raise
    pack.close()
    os.replace(partial, target)


def export_stats(db: sqlite3.Connection, target: Path) -> int:
    """Write usage per answer as tab-separated text. Returns the number of answers.

    This file ships with the public site: answers and counts only, never clues.
    Answers containing digits or symbols are left out.
    """
    target.parent.mkdir(parents=True, exist_ok=True)
    rows = db.execute(
        f"SELECT {', '.join(STATS_COLUMNS)} FROM answers WHERE plain = 1 ORDER BY answer"
    ).fetchall()
    partial = target.with_name(target.name + ".part")
    with partial.open("w", encoding="utf-8", newline="\n") as out:
        out.write("\t".join(STATS_COLUMNS) + "\n")
        out.writelines("\t".join(map(str, row)) + "\n" for row in rows)
    os.replace(partial, target)
    return len(rows)
