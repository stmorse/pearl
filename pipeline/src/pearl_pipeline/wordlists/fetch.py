"""Fetch pinned third-party wordlists into the local data directory.

Each source lands in its own folder, next to a SOURCE.json recording where it
came from and under what license. Source files are never modified after
download: they are the immutable layer that the user's overlay sits on.
"""

import hashlib
import json
import tomllib
import urllib.request
from collections.abc import Callable
from dataclasses import asdict, dataclass
from datetime import UTC, datetime
from importlib import resources
from pathlib import Path

PROVENANCE_FILE = "SOURCE.json"

Downloader = Callable[[str], bytes]


class ChecksumMismatch(Exception):
    """Downloaded bytes do not match the checksum pinned in sources.toml."""


@dataclass(frozen=True)
class Source:
    id: str
    name: str
    repo: str
    commit: str
    path: str
    sha256: str
    license: str
    redistributable: bool

    @property
    def url(self) -> str:
        return f"https://raw.githubusercontent.com/{self.repo}/{self.commit}/{self.path}"

    @property
    def filename(self) -> str:
        return Path(self.path).name


@dataclass(frozen=True)
class FetchResult:
    source: Source
    file: Path
    status: str  # "downloaded" or "up to date"


def load_sources(text: str | None = None) -> list[Source]:
    """Parse the source manifest. With no argument, reads the bundled sources.toml."""
    if text is None:
        text = resources.files(__package__).joinpath("sources.toml").read_text("utf-8")
    sources = [Source(**entry) for entry in tomllib.loads(text).get("source", [])]
    ids = [s.id for s in sources]
    if len(ids) != len(set(ids)):
        raise ValueError("duplicate source id in sources.toml")
    return sources


def sha256_of(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def is_current(source: Source, dest_root: Path) -> bool:
    """True if the source's file is present and matches its pinned checksum."""
    file = dest_root / source.id / source.filename
    return file.is_file() and sha256_of(file) == source.sha256


def _http_get(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": "pearl-pipeline"})
    with urllib.request.urlopen(request, timeout=120) as response:
        return response.read()


def fetch(
    source: Source,
    dest_root: Path,
    *,
    force: bool = False,
    download: Downloader = _http_get,
) -> FetchResult:
    """Fetch one source into `dest_root/<source.id>/`, verifying its checksum."""
    folder = dest_root / source.id
    file = folder / source.filename

    if not force and is_current(source, dest_root):
        _write_provenance(source, folder, keep_existing=True)
        return FetchResult(source, file, "up to date")

    data = download(source.url)
    actual = hashlib.sha256(data).hexdigest()
    if actual != source.sha256:
        raise ChecksumMismatch(
            f"{source.id}: expected sha256 {source.sha256}, got {actual} from {source.url}"
        )

    folder.mkdir(parents=True, exist_ok=True)
    partial = file.with_name(file.name + ".part")
    partial.write_bytes(data)
    partial.replace(file)
    _write_provenance(source, folder, keep_existing=False)
    return FetchResult(source, file, "downloaded")


def _write_provenance(source: Source, folder: Path, *, keep_existing: bool) -> None:
    target = folder / PROVENANCE_FILE
    if keep_existing and target.is_file():
        try:
            if json.loads(target.read_text("utf-8")).get("sha256") == source.sha256:
                return
        except json.JSONDecodeError:
            pass
    record = {
        **asdict(source),
        "url": source.url,
        "file": source.filename,
        "recorded_at": datetime.now(UTC).isoformat(timespec="seconds"),
    }
    target.write_text(json.dumps(record, indent=2) + "\n", "utf-8")
