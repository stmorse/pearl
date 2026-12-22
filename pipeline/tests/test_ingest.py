import os
import sqlite3

import pytest
from synthetic import raw_puzzle, write_archive

from pearl_pipeline import cli
from pearl_pipeline.puzzles import db as pdb
from pearl_pipeline.puzzles import export
from pearl_pipeline.puzzles import ingest as ing


@pytest.fixture
def archive(tmp_path):
    # A Monday before the modern era, and a Monday and Tuesday within it.
    return write_archive(
        tmp_path / "nyt_puzzles",
        [raw_puzzle("1980-01-07"), raw_puzzle("2020-01-06"), raw_puzzle("2020-01-07")],
    )


@pytest.fixture
def db(tmp_path):
    connection = pdb.open_working(tmp_path / "build" / "pearl.sqlite", create=True)
    yield connection
    connection.close()


def count(db, table):
    return db.execute(f"SELECT count(*) FROM {table}").fetchone()[0]


def dump(db):
    """Everything a reader can see, without ids, which are free to change."""
    return db.execute(
        """SELECT p.date, e.seq, e.direction, e.number, e.start, e.length, a.answer, c.text
           FROM entries e JOIN puzzles p ON p.id = e.puzzle_id
           JOIN answers a ON a.id = e.answer_id LEFT JOIN clues c ON c.id = e.clue_id
           ORDER BY p.date, e.seq"""
    ).fetchall()


def test_first_ingest(db, archive):
    report = ing.ingest(db, archive)
    assert (report.added, report.updated, report.unchanged) == (3, 0, 0)
    assert not report.failed and not report.anomalies
    assert count(db, "puzzles") == 3
    # Three copies of a word square: 4 answers, each both across and down.
    assert count(db, "entries") == 3 * 4 * 2
    assert count(db, "clues") == count(db, "answers") == 4


def test_usage_counts(db, archive):
    ing.ingest(db, archive)
    row = db.execute(
        """SELECT uses, modern_uses, first_date, last_date, mon, tue, wed
           FROM answers WHERE answer = 'CAB'"""
    ).fetchone()
    # Twice per puzzle (1-Across and 1-Down), on two Mondays and a Tuesday.
    assert row == (6, 4, "1980-01-07", "2020-01-07", 4, 2, 0)


def test_second_ingest_reads_nothing(db, archive, monkeypatch):
    ing.ingest(db, archive)
    monkeypatch.setattr(ing, "_read", lambda c: pytest.fail(f"opened {c.path}"))
    report = ing.ingest(db, archive)
    assert report.unchanged == 3 and not report.changed


def test_touched_but_identical_file_is_unchanged(db, archive):
    ing.ingest(db, archive)
    os.utime(archive / "2020-01-06.json", (1, 1))
    report = ing.ingest(db, archive)
    assert report.unchanged == 3 and not report.changed


def test_changed_file_replaces_its_puzzle_and_drops_leftovers(db, archive):
    ing.ingest(db, archive)
    changed = raw_puzzle("2020-01-07", rows=["ZOO", "AXE", "PET"], constructors=["Bo Ray"])
    write_archive(archive, [changed])
    report = ing.ingest(db, archive)
    assert (report.added, report.updated, report.unchanged) == (0, 1, 2)
    assert count(db, "puzzles") == 3
    assert db.execute("SELECT uses FROM answers WHERE answer = 'ZOO'").fetchone() == (1,)

    write_archive(archive, [raw_puzzle("2020-01-07")])
    ing.ingest(db, archive)
    assert db.execute("SELECT * FROM answers WHERE answer = 'ZOO'").fetchone() is None
    assert db.execute("SELECT * FROM clues WHERE text = 'Clue for ZOO'").fetchone() is None
    assert db.execute("SELECT name FROM constructors").fetchall() == [("Ann Lee",)]


def test_incremental_result_equals_a_fresh_build(db, archive, tmp_path):
    ing.ingest(db, archive)
    write_archive(archive, [raw_puzzle("2020-01-07", rows=["ZOO", "AXE", "PET"])])
    write_archive(archive, [raw_puzzle("2020-01-08")])
    ing.ingest(db, archive)
    fresh = pdb.open_working(tmp_path / "fresh.sqlite", create=True)
    ing.ingest(fresh, archive)
    usage = f"SELECT {', '.join(export.STATS_COLUMNS)} FROM answers ORDER BY answer"
    assert dump(db) == dump(fresh)
    assert db.execute(usage).fetchall() == fresh.execute(usage).fetchall()
    fresh.close()


def test_worker_processes_give_the_same_result(db, archive, tmp_path, monkeypatch):
    ing.ingest(db, archive, jobs=1)
    parallel = pdb.open_working(tmp_path / "parallel.sqlite", create=True)
    monkeypatch.setattr(ing, "_PARALLEL_THRESHOLD", 1)
    ing.ingest(parallel, archive, jobs=2)
    assert dump(db) == dump(parallel)
    parallel.close()


def test_bad_file_is_reported_and_retried(db, archive):
    bad = archive / "2020-01-08.json"
    bad.write_text("{ not json")
    report = ing.ingest(db, archive)
    assert report.added == 3
    assert [name for name, _ in report.failed] == ["2020-01-08.json"]
    write_archive(archive, [raw_puzzle("2020-01-08")])
    assert ing.ingest(db, archive).added == 1


def test_missing_file_is_kept_until_pruned(db, archive):
    ing.ingest(db, archive)
    (archive / "1980-01-07.json").unlink()
    report = ing.ingest(db, archive)
    assert report.missing == ["1980-01-07.json"]
    assert count(db, "puzzles") == 3
    assert ing.ingest(db, archive, prune=True).pruned == 1
    assert count(db, "puzzles") == count(db, "files") == 2
    assert db.execute("SELECT min(first_date) FROM answers").fetchone() == ("2020-01-06",)


def test_empty_archive_folder_is_an_error(db, tmp_path):
    (tmp_path / "empty").mkdir()
    with pytest.raises(FileNotFoundError):
        ing.ingest(db, tmp_path / "empty", prune=True)


def test_new_parser_version_reads_everything_again(db, archive, monkeypatch):
    ing.ingest(db, archive)
    monkeypatch.setattr(ing, "PARSER_VERSION", 999)
    assert ing.ingest(db, archive).updated == 3
    assert ing.ingest(db, archive).unchanged == 3


def test_a_crash_leaves_the_database_as_it_was(db, archive, monkeypatch):
    ing.ingest(db, archive)
    before = dump(db)
    write_archive(archive, [raw_puzzle("2020-01-08")])

    def crash(_):
        raise RuntimeError("boom")

    monkeypatch.setattr(ing, "_refresh_usage", crash)
    with pytest.raises(RuntimeError):
        ing.ingest(db, archive)
    assert dump(db) == before


def test_pack_and_stats_through_the_command_line(archive, tmp_path, monkeypatch, capsys):
    monkeypatch.setenv("PEARL_DATA_DIR", str(tmp_path))
    assert cli.main(["pack", "build"]) == 1  # nothing ingested yet
    assert "archive ingest" in capsys.readouterr().err

    for command in (["archive", "ingest"], ["archive", "status"], ["pack", "build"]):
        assert cli.main(command) == 0
    assert cli.main(["stats", "export"]) == 0

    pack = sqlite3.connect(tmp_path / "packs" / "nyt.pearlpack")
    tables = {name for (name,) in pack.execute("SELECT name FROM sqlite_master")}
    assert "clues_fts" in tables
    assert not tables & {"files", "anomalies", "clues_unique"}
    assert pack.execute("PRAGMA foreign_key_check").fetchall() == []
    assert pack.execute("PRAGMA application_id").fetchone()[0] == export.PACK_APPLICATION_ID
    found = pack.execute(
        """SELECT DISTINCT a.answer FROM clues_fts f JOIN entries e ON e.clue_id = f.rowid
           JOIN answers a ON a.id = e.answer_id WHERE clues_fts MATCH 'area'"""
    ).fetchall()
    assert found == [("AREA",)]
    pack.close()

    stats = (tmp_path / "build" / "answer-stats.tsv").read_text()
    lines = stats.splitlines()
    assert lines[0].split("\t") == list(export.STATS_COLUMNS)
    assert any(line.startswith("AREA\t") for line in lines)
    assert "Clue for" not in stats


def test_stats_leave_out_answers_with_symbols(db, tmp_path):
    raw = raw_puzzle()
    raw["body"][0]["cells"][0]["answer"] = "7"
    ing.ingest(db, write_archive(tmp_path / "symbols", [raw]))
    export.export_stats(db, tmp_path / "stats.tsv")
    answers = [line.split("\t")[0] for line in (tmp_path / "stats.tsv").read_text().splitlines()]
    assert "7AB" not in answers and "AREA" in answers


def test_older_schema_is_refused(tmp_path):
    path = tmp_path / "old.sqlite"
    db = pdb.open_working(path, create=True)
    pdb.set_meta(db, "schema_version", 0)
    db.close()
    with pytest.raises(pdb.SchemaMismatch):
        pdb.open_working(path)
