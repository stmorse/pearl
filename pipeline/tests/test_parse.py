import json

import pytest
from synthetic import raw_puzzle

from pearl_pipeline.puzzles.parse import CellExtra, grid_slots, parse, split_names


def parse_raw(raw: dict):
    return parse(json.dumps(raw).encode(), key=raw["publicationDate"])


def entry(puzzle, direction, number):
    return next(e for e in puzzle.entries if (e.direction, e.number) == (direction, number))


def kinds(puzzle):
    return {kind for kind, _ in puzzle.anomalies}


def test_plain_puzzle():
    puzzle = parse_raw(raw_puzzle())
    assert puzzle.anomalies == []
    assert puzzle.grid == "CAB.AREABEAD.ADS"
    assert puzzle.weekday == 0  # 2020-01-06 was a Monday
    assert not (puzzle.has_rebus or puzzle.has_circles or puzzle.has_shading)
    first = entry(puzzle, "A", 1)
    assert (first.answer, first.letters, first.plain) == ("CAB", "CAB", True)
    assert (first.start, first.length, first.cells) == (0, 3, None)
    assert first.clue == "Clue for CAB"


def test_grid_slots_uses_standard_numbering():
    assert grid_slots("AB.CD.EF.", 3, 3) == {
        ("A", 1): (0, 2),
        ("D", 1): (0, 3),
        ("D", 2): (1, 3),
        ("A", 3): (3, 2),
        ("A", 4): (6, 2),
    }


def test_rebus_cell():
    raw = raw_puzzle()
    raw["body"][0]["cells"][0].update(answer="SCAR", moreAnswers={"valid": ["S"]})
    puzzle = parse_raw(raw)
    assert puzzle.has_rebus
    assert puzzle.grid[0] == "S"
    assert entry(puzzle, "A", 1).answer == "SCARAB"
    assert entry(puzzle, "A", 1).plain
    assert puzzle.extras == [CellExtra(0, "SCAR", ("S",), None)]


def test_symbols_and_digits_are_not_plain():
    raw = raw_puzzle()
    raw["body"][0]["cells"][0]["answer"] = "♥"
    raw["body"][0]["cells"][5]["answer"] = "7"
    puzzle = parse_raw(raw)
    heart = entry(puzzle, "A", 1)
    assert (heart.answer, heart.letters, heart.plain) == ("♥AB", "AB", False)
    assert puzzle.grid[0] == "?"
    assert puzzle.grid[5] == "7"
    # A digit fits in the grid, so only the symbol needs a side record.
    assert [x.cell for x in puzzle.extras] == [0]


def test_cell_with_no_answer_has_no_letters_form():
    raw = raw_puzzle()
    del raw["body"][0]["cells"][0]["answer"]
    puzzle = parse_raw(raw)
    assert entry(puzzle, "A", 1).answer == "?AB"
    assert entry(puzzle, "A", 1).letters is None
    assert not entry(puzzle, "A", 1).plain
    assert "cell_without_answer" in kinds(puzzle)


def test_circles_and_shading():
    raw = raw_puzzle()
    raw["body"][0]["cells"][0]["type"] = 2
    raw["body"][0]["cells"][1]["type"] = 3
    puzzle = parse_raw(raw)
    assert puzzle.has_circles and puzzle.has_shading
    assert [(x.cell, x.mark) for x in puzzle.extras] == [(0, "circle"), (1, "shade")]


def test_bent_entry_keeps_its_cells():
    raw = raw_puzzle()
    raw["body"][0]["clues"].append(
        {"cells": [0, 1, 5, 6], "direction": "Around", "text": [{"plain": "Bends"}]}
    )
    puzzle = parse_raw(raw)
    bent = puzzle.entries[-1]
    assert (bent.direction, bent.number, bent.cells) == ("X", None, (0, 1, 5, 6))
    assert bent.answer == "CARE"
    assert kinds(puzzle) == {"bent_entry"}


@pytest.mark.parametrize(
    ("text", "clue", "formatted"),
    [
        ({"plain": " Two   spaces\nand a break "}, "Two spaces and a break", ""),
        ({"plain": "Same", "formatted": "Same"}, "Same", ""),
        ({"plain": "Q & A", "formatted": "Q &amp; A"}, "Q & A", ""),
        ({"plain": "*Fork", "formatted": "<i>Fork</i>"}, "*Fork", "<i>Fork</i>"),
        ({"formatted": "<b>Only</b> this"}, "Only this", "<b>Only</b> this"),
        ({"plain": ""}, None, ""),
    ],
)
def test_clue_text(text, clue, formatted):
    raw = raw_puzzle()
    raw["body"][0]["clues"][0]["text"] = [text]
    parsed = parse_raw(raw)
    assert (parsed.entries[0].clue, parsed.entries[0].formatted) == (clue, formatted)
    assert ("empty_clue" in kinds(parsed)) == (clue is None)


def test_links_and_bad_links():
    raw = raw_puzzle()
    raw["body"][0]["clues"][0]["relatives"] = [2, 2, 99]
    puzzle = parse_raw(raw)
    assert puzzle.links == [(0, 2)]
    assert kinds(puzzle) == {"bad_link"}


def test_numbering_problems_are_reported():
    raw = raw_puzzle()
    clues = raw["body"][0]["clues"]
    clues[0]["label"] = "77"
    clues[1]["cells"] = clues[1]["cells"][:-1]
    assert kinds(parse_raw(raw)) == {"slot_without_clue", "clue_without_slot", "slot_mismatch"}


def test_editor_is_mapped_and_unknown_editor_is_reported():
    assert parse_raw(raw_puzzle(editor="W. Shortz")).editor == "Will Shortz"
    puzzle = parse_raw(raw_puzzle(editor="Someone Else"))
    assert puzzle.editor == "Someone Else"
    assert puzzle.anomalies == [("unknown_editor", "Someone Else")]


@pytest.mark.parametrize(
    ("credit", "names"),
    [
        ("Ann Lee", ["Ann Lee"]),
        (" Ann Lee ", ["Ann Lee"]),
        ("Ann Lee and Bo Ray", ["Ann Lee", "Bo Ray"]),
        ("Ann Lee & Bo Ray", ["Ann Lee", "Bo Ray"]),
        ("Ann Lee, Bo Ray and Cy Orr", ["Ann Lee", "Bo Ray", "Cy Orr"]),
        ("Ann Lee, Bo Ray, and Cy Orr", ["Ann Lee", "Bo Ray", "Cy Orr"]),
        ("Ann and Bo Lee", ["Ann and Bo Lee"]),
        ("Bo Ray, Jr.", ["Bo Ray, Jr."]),
        ("Bo Ray, Jr. and Ann Lee", ["Bo Ray, Jr.", "Ann Lee"]),
        ("Sandy Anderson", ["Sandy Anderson"]),
        ("", []),
    ],
)
def test_split_names(credit, names):
    assert split_names(credit) == names


def test_repeated_notes_are_merged():
    puzzle = parse_raw(raw_puzzle(notes=[{"text": "Hi"}, {"text": "Hi"}, {"text": "Bye"}]))
    assert puzzle.notes == "Hi\n\nBye"


def test_wrong_cell_count_is_an_error():
    raw = raw_puzzle()
    raw["body"][0]["cells"].pop()
    with pytest.raises(ValueError):
        parse_raw(raw)
