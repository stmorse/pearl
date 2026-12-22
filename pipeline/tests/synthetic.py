"""Made-up puzzles in the archive's JSON shape. No published content."""

import json
from pathlib import Path

from pearl_pipeline.puzzles.parse import grid_slots

# A word square: each answer appears both across and down.
ROWS = ["CAB.", "AREA", "BEAD", ".ADS"]


def raw_puzzle(date: str = "2020-01-06", rows: list[str] = ROWS, **overrides) -> dict:
    """A valid puzzle. '.' in `rows` is a block; clues read "Clue for <ANSWER>"."""
    width, height = len(rows[0]), len(rows)
    grid = "".join(rows)
    cells = [{} if ch == "." else {"answer": ch, "type": 1} for ch in grid]
    clues = []
    for direction, name in (("A", "Across"), ("D", "Down")):
        step = 1 if direction == "A" else width
        for (d, number), (start, length) in grid_slots(grid, width, height).items():
            if d != direction:
                continue
            indexes = [start + step * i for i in range(length)]
            answer = "".join(grid[i] for i in indexes)
            clues.append(
                {
                    "cells": indexes,
                    "direction": name,
                    "label": str(number),
                    "text": [{"plain": f"Clue for {answer}"}],
                }
            )
    return {
        "body": [
            {"cells": cells, "clues": clues, "dimensions": {"width": width, "height": height}}
        ],
        "constructors": ["Ann Lee"],
        "editor": "Will Shortz",
        "publicationDate": date,
        **overrides,
    }


def write_archive(folder: Path, puzzles: list[dict]) -> Path:
    folder.mkdir(parents=True, exist_ok=True)
    for puzzle in puzzles:
        (folder / f"{puzzle['publicationDate']}.json").write_text(json.dumps(puzzle), "utf-8")
    return folder
