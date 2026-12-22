"""Opening the working database."""

import sqlite3
from importlib import resources
from pathlib import Path

# The shape of the tables. A mismatch means the database must be rebuilt.
SCHEMA_VERSION = 1

# How files are parsed. Bump when parse.py changes its output, so that files
# which have not changed on disk are read again.
PARSER_VERSION = 1

# Will Shortz's first puzzle as editor. Uses from here on count as "modern".
MODERN_SINCE = "1993-11-21"

WEEKDAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")


class SchemaMismatch(Exception):
    """The database on disk was built with a different schema."""


def sql(name: str) -> str:
    return resources.files(__package__).joinpath(name).read_text("utf-8")


def get_meta(db: sqlite3.Connection, key: str) -> str | None:
    row = db.execute("SELECT value FROM meta WHERE key = ?", (key,)).fetchone()
    return row[0] if row else None


def set_meta(db: sqlite3.Connection, key: str, value: object) -> None:
    db.execute("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", (key, str(value)))


def open_working(path: Path, *, create: bool = False) -> sqlite3.Connection:
    """Open the working database. With `create`, make an empty one if it is missing."""
    is_new = not path.exists()
    if is_new:
        if not create:
            raise FileNotFoundError(f"no database at {path}; run `pearl archive ingest` first")
        path.parent.mkdir(parents=True, exist_ok=True)

    # Autocommit mode: transactions are opened explicitly where they are wanted.
    db = sqlite3.connect(path, isolation_level=None)
    db.execute("PRAGMA foreign_keys = ON")
    # 256 MB of page cache. The 2 MB default makes a full ingest spill constantly.
    db.execute("PRAGMA cache_size = -262144")
    if is_new:
        db.executescript(sql("schema.sql") + sql("schema_build.sql"))
        set_meta(db, "schema_version", SCHEMA_VERSION)
        set_meta(db, "parser_version", PARSER_VERSION)
    elif get_meta(db, "schema_version") != str(SCHEMA_VERSION):
        db.close()
        raise SchemaMismatch(
            f"{path} was built with an older schema; delete it and run `pearl archive ingest`"
        )
    return db
