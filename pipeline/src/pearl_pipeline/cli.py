"""The `pearl` command line tool."""

import argparse
import sys

from . import __version__
from .paths import wordlists_dir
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

    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    return args.run(args)


if __name__ == "__main__":
    raise SystemExit(main())
