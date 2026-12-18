import hashlib
import json

import pytest

from pearl_pipeline.wordlists import fetch as wl

CONTENT = b"ALPHA;50\nBRAVO;60\n"


def make_source(**overrides) -> wl.Source:
    fields = dict(
        id="demo",
        name="Demo list",
        repo="someone/demo-list",
        commit="abc123",
        path="lists/demo.dict",
        sha256=hashlib.sha256(CONTENT).hexdigest(),
        license="MIT",
        redistributable=True,
    )
    return wl.Source(**{**fields, **overrides})


def test_bundled_manifest_is_well_formed():
    sources = wl.load_sources()
    assert sources, "sources.toml should list at least one source"
    for source in sources:
        assert len(source.commit) == 40, f"{source.id}: pin a full commit sha"
        assert len(source.sha256) == 64
        assert source.url.startswith("https://raw.githubusercontent.com/")


def test_duplicate_ids_are_rejected():
    entry = '[[source]]\nid="a"\nname="A"\nrepo="r/r"\ncommit="c"\npath="p"\n'
    entry += 'sha256="s"\nlicense="MIT"\nredistributable=true\n'
    with pytest.raises(ValueError):
        wl.load_sources(entry + entry)


def test_url_pins_the_commit():
    assert make_source().url == (
        "https://raw.githubusercontent.com/someone/demo-list/abc123/lists/demo.dict"
    )


def test_fetch_writes_file_and_provenance(tmp_path):
    source = make_source()
    result = wl.fetch(source, tmp_path, download=lambda url: CONTENT)

    assert result.status == "downloaded"
    assert result.file == tmp_path / "demo" / "demo.dict"
    assert result.file.read_bytes() == CONTENT

    record = json.loads((tmp_path / "demo" / wl.PROVENANCE_FILE).read_text())
    assert record["commit"] == "abc123"
    assert record["license"] == "MIT"
    assert record["redistributable"] is True
    assert record["url"] == source.url


def test_fetch_skips_download_when_file_is_current(tmp_path):
    source = make_source()
    wl.fetch(source, tmp_path, download=lambda url: CONTENT)

    def must_not_download(url):
        raise AssertionError("should not download a file that is already current")

    assert wl.fetch(source, tmp_path, download=must_not_download).status == "up to date"


def test_fetch_adds_provenance_to_a_file_that_was_placed_by_hand(tmp_path):
    source = make_source()
    (tmp_path / "demo").mkdir()
    (tmp_path / "demo" / "demo.dict").write_bytes(CONTENT)

    wl.fetch(source, tmp_path, download=lambda url: b"unused")

    assert (tmp_path / "demo" / wl.PROVENANCE_FILE).is_file()


def test_force_downloads_again(tmp_path):
    source = make_source()
    wl.fetch(source, tmp_path, download=lambda url: CONTENT)
    calls = []

    def download(url):
        calls.append(url)
        return CONTENT

    assert wl.fetch(source, tmp_path, force=True, download=download).status == "downloaded"
    assert calls == [source.url]


def test_checksum_mismatch_leaves_nothing_behind(tmp_path):
    source = make_source()
    with pytest.raises(wl.ChecksumMismatch):
        wl.fetch(source, tmp_path, download=lambda url: b"tampered")
    assert not (tmp_path / "demo").exists()


def test_checksum_mismatch_keeps_the_existing_file(tmp_path):
    source = make_source()
    wl.fetch(source, tmp_path, download=lambda url: CONTENT)
    with pytest.raises(wl.ChecksumMismatch):
        wl.fetch(source, tmp_path, force=True, download=lambda url: b"tampered")
    assert (tmp_path / "demo" / "demo.dict").read_bytes() == CONTENT
