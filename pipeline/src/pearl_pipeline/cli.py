"""The `pearl` command line tool."""

import argparse
import sqlite3
import sys
import time
from contextlib import closing
from pathlib import Path

from . import __version__, paths
from .paths import wordlists_dir
from .puzzles import db as pdb
from .puzzles import export
from .puzzles import ingest as ing
from .wordlists import fetch as wl


def _select(sources: list[wl.Source], only: list[str] | None) -> list[wl.Source]:
    if not only:
        return sources
    known = {s.id for s in sources}
    unknown = [i for i in only if i not in known]
    if unknown:
        raise SystemExit(f"unknown source id: {', '.join(unknown)} (known: {', '.join(known)})")
    return [s for s in sources if s.id in only]


def cmd_wordlists_list(args: argparse.Namespace) -> int:
    dest = wordlists_dir()
    print(f"wordlists directory: {dest}")
    for source in wl.load_sources():
        state = "present" if wl.is_current(source, dest) else "missing"
        ship = "can ship" if source.redistributable else "local only"
        print(f"  {source.id:<26} {state:<8} {source.license:<14} {ship:<11} {source.name}")
    return 0


def cmd_wordlists_fetch(args: argparse.Namespace) -> int:
    dest = wordlists_dir()
    failed = False
    for source in _select(wl.load_sources(), args.only):
        try:
            result = wl.fetch(source, dest, force=args.force)
        except (wl.ChecksumMismatch, OSError) as error:
            print(f"  {source.id}: FAILED: {error}", file=sys.stderr)
            failed = True
            continue
        print(f"  {source.id}: {result.status} ({result.file})")
    return 1 if failed else 0


def _megabytes(path: Path) -> str:
    return f"{path.stat().st_size / 1e6:.1f} MB"


def cmd_archive_ingest(args: argparse.Namespace) -> int:
    started = time.monotonic()
    with closing(pdb.open_working(paths.working_db(), create=True)) as db:
        report = ing.ingest(
            db, paths.archive_dir(), force=args.force, prune=args.prune, jobs=args.jobs
        )
        ing.write_anomalies(db, paths.anomalies_file())

    print(
        f"{report.added} added, {report.updated} updated, {report.unchanged} unchanged"
        f" ({time.monotonic() - started:.1f}s)"
    )
    if report.pruned:
        print(f"{report.pruned} removed because their file is gone")
    if report.missing:
        print(f"{len(report.missing)} in the database have no file; --prune removes them")
    if report.anomalies:
        print(f"anomalies on record ({paths.anomalies_file()}):")
        for kind, count in report.anomalies.most_common():
            print(f"  {kind:<20} {count}")
    for name, error in report.failed:
        print(f"  {name}: FAILED: {error}", file=sys.stderr)
    return 1 if report.failed else 0


def cmd_archive_status(args: argparse.Namespace) -> int:
    path = paths.working_db()
    with closing(pdb.open_working(path)) as db:
        print(f"{path} ({_megabytes(path)}), updated {pdb.get_meta(db, 'updated_at')}")
        first, last = db.execute("SELECT min(date), max(date) FROM puzzles").fetchone()
        print(f"  puzzles run {first} to {last}")
        for table in ("puzzles", "constructors", "entries", "answers", "clues"):
            count = db.execute(f"SELECT count(*) FROM {table}").fetchone()[0]
            print(f"  {table:<13} {count:>9,}")
    return 0


def cmd_pack_build(args: argparse.Namespace) -> int:
    pdb.open_working(paths.working_db()).close()  # fail early if missing or outdated
    target = paths.pack_file()
    export.build_pack(paths.working_db(), target)
    print(f"{target} ({_megabytes(target)})")
    print("contains clues and grids: for your own use, do not publish")
    return 0


def cmd_stats_export(args: argparse.Namespace) -> int:
    target = paths.answer_stats_file()
    with closing(pdb.open_working(paths.working_db())) as db:
        count = export.export_stats(db, target)
    print(f"{target}: {count:,} answers ({_megabytes(target)})")
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="pearl", description="pearl's offline data pipeline")
    parser.add_argument("--version", action="version", version=f"pearl-pipeline {__version__}")
    commands = parser.add_subparsers(dest="command", required=True)

    wordlists = commands.add_parser("wordlists", help="third-party wordlist sources")
    wl_commands = wordlists.add_subparsers(dest="wordlists_command", required=True)

    wl_list = wl_commands.add_parser("list", help="show known sources and whether each is present")
    wl_list.set_defaults(run=cmd_wordlists_list)

    wl_fetch = wl_commands.add_parser("fetch", help="download sources that are missing")
    wl_fetch.add_argument("--only", action="append", metavar="ID", help="fetch just this source")
    wl_fetch.add_argument("--force", action="store_true", help="download even if already present")
    wl_fetch.set_defaults(run=cmd_wordlists_fetch)

    archive = commands.add_parser("archive", help="the puzzle archive and its database")
    ar_commands = archive.add_subparsers(dest="archive_command", required=True)

    ar_ingest = ar_commands.add_parser("ingest", help="load new and changed puzzles")
    ar_ingest.add_argument("--force", action="store_true", help="read every file again")
    ar_ingest.add_argument("--prune", action="store_true", help="drop puzzles whose file is gone")
    ar_ingest.add_argument("--jobs", type=int, metavar="N", help="worker processes")
    ar_ingest.set_defaults(run=cmd_archive_ingest)

    ar_status = ar_commands.add_parser("status", help="show what the database holds")
    ar_status.set_defaults(run=cmd_archive_status)

    pack = commands.add_parser("pack", help="the puzzle pack the app loads")
    pack_commands = pack.add_subparsers(dest="pack_command", required=True)
    pack_build = pack_commands.add_parser("build", help="build the pack from the database")
    pack_build.set_defaults(run=cmd_pack_build)

    stats = commands.add_parser("stats", help="answer usage statistics")
    stats_commands = stats.add_subparsers(dest="stats_command", required=True)
    stats_export = stats_commands.add_parser("export", help="write the stats file the site ships")
    stats_export.set_defaults(run=cmd_stats_export)

    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        return args.run(args)
    except (FileNotFoundError, pdb.SchemaMismatch, sqlite3.OperationalError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
