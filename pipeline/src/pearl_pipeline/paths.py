"""Where the pipeline reads and writes local data.

Everything under the data directory is local-only and gitignored.
"""

import os
from pathlib import Path

# pipeline/src/pearl_pipeline/paths.py -> repo root is three levels above the package.
_REPO_ROOT = Path(__file__).resolve().parents[3]


def data_dir() -> Path:
    """The local data directory. Override with the PEARL_DATA_DIR environment variable."""
    override = os.environ.get("PEARL_DATA_DIR")
    return Path(override).expanduser().resolve() if override else _REPO_ROOT / "data"


def wordlists_dir() -> Path:
    return data_dir() / "wordlists"


def archive_dir() -> Path:
    return data_dir() / "nyt_puzzles"


def working_db() -> Path:
    return data_dir() / "build" / "pearl.sqlite"


def anomalies_file() -> Path:
    return data_dir() / "build" / "anomalies.tsv"


def answer_stats_file() -> Path:
    return data_dir() / "build" / "answer-stats.tsv"


def pack_file() -> Path:
    return data_dir() / "packs" / "nyt.pearlpack"
