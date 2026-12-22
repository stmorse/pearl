"""Turn one puzzle in the NYT API's JSON shape into plain records.

Nothing here touches the database. Anything surprising is recorded as an
anomaly and parsing carries on, so one odd puzzle never stops an ingest.
"""

import html
import json
import re
import tomllib
from dataclasses import dataclass, field
from datetime import date
from functools import cache
from importlib import resources

BLOCK = "."
UNKNOWN = "?"
MARKS = {2: "circle", 3: "shade"}
DIRECTIONS = {"Across": "A", "Down": "D"}

_SPACES = re.compile(r"\s+")
_TAGS = re.compile(r"<[^>]*>")
_LETTERS = re.compile(r"[A-Z]+")
_NOT_LETTERS = re.compile(r"[^A-Z]")
_NAME_SUFFIX = re.compile(r",\s*(Jr|Sr|II|III|IV)\b")
_NAME_SEPARATOR = re.compile(r"\s*,\s*(?:and\s+|&\s*)?|\s+and\s+|\s*&\s*|\s*/\s*")


@dataclass(frozen=True)
class Entry:
    direction: str
    number: int | None
    start: int
    length: int
    cells: tuple[int, ...] | None  # only for entries that bend
    answer: str
    letters: str | None
    plain: bool
    clue: str | None
    formatted: str


@dataclass(frozen=True)
class CellExtra:
    cell: int
    answer: str | None
    alternates: tuple[str, ...]
    mark: str | None


@dataclass
class Puzzle:
    outlet: str
    key: str
    date: str
    weekday: int
    width: int
    height: int
    title: str | None
    byline: str | None
    constructors: list[str]
    editor: str | None
    notes: str | None
    grid: str
    has_rebus: bool
    has_circles: bool
    has_shading: bool
    has_overlay: bool
    entries: list[Entry]
    extras: list[CellExtra]
    links: list[tuple[int, int]]
    anomalies: list[tuple[str, str]] = field(default_factory=list)


def tidy(text: str | None) -> str:
    """Trim, and collapse runs of whitespace to one space."""
    return _SPACES.sub(" ", text or "").strip()


@cache
def _editors() -> dict[str, str]:
    text = resources.files(__package__).joinpath("editors.toml").read_text("utf-8")
    return tomllib.loads(text)["editors"]


def split_names(credit: str) -> list[str]:
    """Split a joint credit into people, only where every part is a full name.

    "Ann Lee and Bo Ray" is two people. "Ann and Bo Lee" stays whole: the first
    part has no surname, and assigning one would be a guess.
    """
    credit = tidy(credit)
    protected = _NAME_SUFFIX.sub(r"\0\1", credit)
    parts = [part for part in _NAME_SEPARATOR.split(protected) if part]
    parts = [part.replace("\0", ", ") for part in parts]
    if len(parts) > 1 and all(" " in part for part in parts):
        return parts
    return [credit] if credit else []


def grid_slots(grid: str, width: int, height: int) -> dict[tuple[str, int], tuple[int, int]]:
    """The standard numbering: (direction, number) -> (start cell, length)."""
    slots = {}
    number = 0

    def is_open(row: int, col: int) -> bool:
        return 0 <= row < height and 0 <= col < width and grid[row * width + col] != BLOCK

    for row in range(height):
        for col in range(width):
            if not is_open(row, col):
                continue
            across = not is_open(row, col - 1) and is_open(row, col + 1)
            down = not is_open(row - 1, col) and is_open(row + 1, col)
            if not (across or down):
                continue
            number += 1
            for wanted, name, d_row, d_col in ((across, "A", 0, 1), (down, "D", 1, 0)):
                if wanted:
                    length = 1
                    while is_open(row + d_row * length, col + d_col * length):
                        length += 1
                    slots[(name, number)] = (row * width + col, length)
    return slots


def _is_straight(cells: list[int], direction: str, width: int) -> bool:
    step = {"A": 1, "D": width}.get(direction)
    if step is None or any(b - a != step for a, b in zip(cells, cells[1:], strict=False)):
        return False
    return direction == "D" or cells[0] // width == cells[-1] // width


def _parse_cells(raw_cells: list[dict], problem) -> tuple[str, list[str | None], list[CellExtra]]:
    grid, answers, extras = [], [], []
    for index, cell in enumerate(raw_cells):
        if not cell:
            grid.append(BLOCK)
            answers.append(None)
            continue

        answer = cell.get("answer")
        answer = answer.strip().upper() if answer else None
        if answer is None:
            problem("cell_without_answer", f"cell {index}")
        fits = answer is not None and re.fullmatch(r"[A-Z0-9]", answer) is not None
        stand_in = re.search(r"[A-Z0-9]", answer or "")
        grid.append(stand_in.group() if stand_in else UNKNOWN)
        answers.append(answer)

        kind = cell.get("type")
        if kind not in (1, None) and kind not in MARKS:
            problem("unknown_cell_type", f"cell {index}: type {kind}")
        mark = MARKS.get(kind)
        alternates = tuple((cell.get("moreAnswers") or {}).get("valid") or ())
        full = answer if not fits else None
        if full or alternates or mark:
            extras.append(CellExtra(index, full, alternates, mark))
    return "".join(grid), answers, extras


def _parse_clue_text(parts: list[dict]) -> tuple[str | None, str]:
    plain = tidy(" ".join(part.get("plain") or "" for part in parts))
    formatted = tidy(" ".join(part.get("formatted") or "" for part in parts))
    if not plain:
        plain = tidy(html.unescape(_TAGS.sub("", formatted)))
    if tidy(html.unescape(formatted)) == plain:
        formatted = ""
    return plain or None, formatted


def _parse_entry(raw: dict, answers: list[str | None], width: int, problem) -> Entry:
    cells = raw["cells"]
    label = str(raw.get("label") or "")
    name = f"{label}-{raw.get('direction')}"
    direction = DIRECTIONS.get(raw.get("direction"), "X")
    straight = _is_straight(cells, direction, width)
    if not straight:
        direction = "X"
        problem("bent_entry", name)

    parts = [answers[i] for i in cells]
    answer = "".join(part or UNKNOWN for part in parts)
    clue, formatted = _parse_clue_text(raw.get("text") or [])
    if clue is None:
        problem("empty_clue", name)

    return Entry(
        direction=direction,
        number=int(label) if label.isascii() and label.isdigit() else None,
        start=cells[0],
        length=len(cells),
        cells=None if straight else tuple(cells),
        answer=answer,
        letters=_NOT_LETTERS.sub("", answer) if all(parts) else None,
        plain=_LETTERS.fullmatch(answer) is not None,
        clue=clue,
        formatted=formatted,
    )


def _check_numbering(grid: str, width: int, height: int, entries: list[Entry], problem) -> None:
    expected = grid_slots(grid, width, height)
    found = {(e.direction, e.number): (e.start, e.length) for e in entries if e.direction != "X"}
    for slot in sorted(expected.keys() - found.keys()):
        problem("slot_without_clue", f"{slot[1]}{slot[0]}")
    for slot, place in found.items():
        if slot not in expected:
            problem("clue_without_slot", f"{slot[1]}{slot[0]}")
        elif expected[slot] != place:
            problem("slot_mismatch", f"{slot[1]}{slot[0]}: grid {expected[slot]}, file {place}")


def parse(raw: bytes, *, outlet: str = "nyt", key: str) -> Puzzle:
    """Parse one file. `key` is the file's name without its extension."""
    data = json.loads(raw)
    body = data["body"][0]
    width, height = body["dimensions"]["width"], body["dimensions"]["height"]
    anomalies: list[tuple[str, str]] = []

    def problem(kind: str, detail: str) -> None:
        anomalies.append((kind, detail))

    if len(body["cells"]) != width * height:
        raise ValueError(f"{len(body['cells'])} cells in a {width}x{height} grid")
    published = data["publicationDate"]
    if published != key:
        problem("date_mismatch", f"file is {key}, puzzle says {published}")

    grid, answers, extras = _parse_cells(body["cells"], problem)
    entries = [_parse_entry(clue, answers, width, problem) for clue in body["clues"]]
    _check_numbering(grid, width, height, entries, problem)

    links = set()
    for seq, clue in enumerate(body["clues"]):
        for target in clue.get("relatives") or ():
            if 0 <= target < len(entries):
                links.add((seq, target))
            else:
                problem("bad_link", f"entry {seq} points at {target}")

    editor = tidy(data.get("editor")) or None
    if editor is None:
        problem("no_editor", "")
    elif editor not in _editors():
        problem("unknown_editor", editor)

    credits = [tidy(credit) for credit in data.get("constructors") or []]
    names = [name for credit in credits for name in split_names(credit)]
    if not names:
        problem("no_constructor", "")
    notes = [(note.get("text") or "").strip() for note in data.get("notes") or []]

    return Puzzle(
        outlet=outlet,
        key=key,
        date=published,
        weekday=date.fromisoformat(published).weekday(),
        width=width,
        height=height,
        title=tidy(data.get("title")) or None,
        byline=", ".join(c for c in credits if c) or None,
        constructors=list(dict.fromkeys(names)),
        editor=_editors().get(editor, editor) if editor else None,
        notes="\n\n".join(dict.fromkeys(n for n in notes if n)) or None,
        grid=grid,
        has_rebus=any(len(answer or "") > 1 for answer in answers),
        has_circles=any(extra.mark == "circle" for extra in extras),
        has_shading=any(extra.mark == "shade" for extra in extras),
        has_overlay=bool(body.get("overlays")),
        entries=entries,
        extras=extras,
        links=sorted(links),
        anomalies=anomalies,
    )
