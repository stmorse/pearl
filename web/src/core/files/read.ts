// What the two readers share: turning what a file says into a puzzle pearl can
// hold, and keeping track of what it can't.

import { BLOCK, type Direction, type Grid, layoutOf, slotText } from '../grid/grid.ts'
import type { Clues } from '../grid/library.ts'
import { plural } from '../plural.ts'
import type { Puzzle } from './puzzle.ts'

/** A file that can't be opened. The message is for the user. */
export class FileProblem extends Error {}

export interface ReadFile {
  puzzle: Puzzle
  /** What was changed or left out. */
  notes: string[]
}

/** Larger than any published crossword in common use; the page would crawl. */
const LARGEST = 50

export function checkSize(width: number, height: number): void {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new FileProblem('This file is damaged: it has no grid size.')
  }
  if (width > LARGEST || height > LARGEST) {
    throw new FileProblem(`This grid is ${width}×${height}. The largest pearl can open is ${LARGEST}×${LARGEST}.`)
  }
}

/** Collects letters as a file gives them, reducing each to what a square can hold. */
export class Squares {
  private readonly cells: string[] = []
  private shortened = 0
  private refused = 0

  block(): void {
    this.cells.push(BLOCK)
  }

  /** An answer of any length, or '' for none. */
  open(answer: string): void {
    const letters = answer.normalize('NFKD').replace(/\p{M}/gu, '').toUpperCase()
    if (/^[A-Z]/.test(letters)) {
      if (letters.length > 1) this.shortened++
      this.cells.push(letters[0])
    } else {
      if (letters !== '') this.refused++
      this.cells.push('')
    }
  }

  grid(width: number, height: number): Grid {
    return { width, height, cells: this.cells }
  }

  notes(): string[] {
    const notes: string[] = []
    if (this.shortened > 0) notes.push(`${plural(this.shortened, 'rebus square')} kept only the first letter.`)
    if (this.refused > 0) notes.push(`${plural(this.refused, 'square')} without a letter A–Z left empty.`)
    return notes
  }
}

/** A clue, and the square and direction its entry starts in. */
export interface PlacedClue {
  start: number
  direction: Direction
  text: string
}

/** File clues by answer, as pearl keeps them. */
export function clueBook(grid: Grid, placed: PlacedClue[]): { clues: Clues; notes: string[] } {
  const { slotAt } = layoutOf(grid)
  const clues: Record<string, string> = {}
  let unfinished = 0
  let clashing = 0
  let homeless = 0
  for (const { start, direction, text } of placed) {
    if (text === '') continue
    const slot = slotAt[direction][start]
    const answer = slot?.cells[0] === start ? slotText(grid, slot) : null
    if (answer === null) homeless++
    else if (answer.includes('?')) unfinished++
    else if (answer in clues && clues[answer] !== text) clashing++
    else clues[answer] = text
  }
  const notes: string[] = []
  const leftOut = (count: number, why: string) => {
    if (count > 0) notes.push(`${plural(count, 'clue')} left out: ${why}.`)
  }
  leftOut(unfinished, 'pearl keeps clues only for finished entries')
  leftOut(clashing, 'the same answer appears twice, and shares one clue')
  leftOut(homeless, 'no entry starts where they belong')
  return { clues, notes }
}
