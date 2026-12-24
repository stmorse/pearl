import { type Direction, type Grid, layoutOf, slotText } from '../grid/grid.ts'
import type { Clues } from '../grid/library.ts'

/** What goes into a file, whatever its format. */
export interface Puzzle {
  title: string
  author: string
  grid: Grid
  clues: Clues
}

export interface Entry {
  number: number
  direction: Direction
  /** With `?` for each empty square. */
  answer: string
  /** Empty if there is none yet. */
  clue: string
}

/** Every entry with its clue: acrosses, then downs. */
export function entries({ grid, clues }: Pick<Puzzle, 'grid' | 'clues'>): Entry[] {
  return layoutOf(grid).slots.map((slot) => {
    const answer = slotText(grid, slot)
    return { number: slot.number, direction: slot.direction, answer, clue: (clues[answer] ?? '').trim() }
  })
}

export function copyright({ author }: Puzzle, year: number): string {
  return author.trim() && `© ${year} ${author.trim()}`
}
