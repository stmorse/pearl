// The open .ipuz format: http://www.ipuz.org/ (copy: https://libipuz.org/ipuz-spec.html).
// It is JSON, takes any character, and can hold a grid that isn't finished.

import { BLOCK, type Direction, layoutOf } from '../grid/grid.ts'
import { copyright, entries, type Puzzle } from './puzzle.ts'

export function writeIpuz(puzzle: Puzzle, year: number): string {
  const { grid } = puzzle
  const { numbers } = layoutOf(grid)
  const rows = <T>(values: readonly T[]) =>
    Array.from({ length: grid.height }, (_, y) => values.slice(y * grid.width, (y + 1) * grid.width))
  const all = entries(puzzle)
  const clues = (direction: Direction) =>
    all.filter((entry) => entry.direction === direction).map(({ number, clue }) => [number, html(clue)])
  const rights = copyright(puzzle, year)

  return JSON.stringify({
    version: 'http://ipuz.org/v2',
    kind: ['http://ipuz.org/crossword#1'],
    ...(puzzle.title.trim() && { title: html(puzzle.title.trim()) }),
    ...(puzzle.author.trim() && { author: html(puzzle.author.trim()) }),
    ...(rights && { copyright: rights }),
    origin: 'pearl',
    dimensions: { width: grid.width, height: grid.height },
    // The format's own defaults, spelled out for readers that need them.
    block: '#',
    empty: 0,
    puzzle: rows(grid.cells.map((cell, index) => (cell === BLOCK ? '#' : numbers[index]))),
    solution: rows(grid.cells.map((cell) => (cell === BLOCK ? '#' : cell || 0))),
    clues: { Across: clues('across'), Down: clues('down') },
  })
}

/** Clues and names are HTML in this format, so these must be written as entities. */
function html(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}
