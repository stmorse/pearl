import { BLOCK, type Grid, layoutOf, type Slot, slotText } from './grid.ts'

export interface GridStats {
  words: number
  blocks: number
  /** Squares that take a letter, and how many have one. */
  open: number
  filled: number
  averageLength: number
  /** How many slots there are of each length, shortest first. */
  lengths: { length: number; count: number }[]
  /** Finished entries that appear more than once. */
  duplicates: { answer: string; slots: Slot[] }[]
  twoLetter: Slot[]
  /** Open squares that only one entry, or none, runs through. */
  unchecked: number[]
  /** Whether blocks cut the grid into separate pieces. */
  divided: boolean
}

export function gridStats(grid: Grid): GridStats {
  const { slots, slotAt } = layoutOf(grid)
  const open = grid.cells.flatMap((cell, index) => (cell === BLOCK ? [] : [index]))

  const byLength = new Map<number, number>()
  const byAnswer = new Map<string, Slot[]>()
  for (const slot of slots) {
    byLength.set(slot.cells.length, (byLength.get(slot.cells.length) ?? 0) + 1)
    const answer = slotText(grid, slot)
    if (!answer.includes('?')) byAnswer.set(answer, [...(byAnswer.get(answer) ?? []), slot])
  }
  const letters = slots.reduce((sum, slot) => sum + slot.cells.length, 0)

  return {
    words: slots.length,
    blocks: grid.cells.length - open.length,
    open: open.length,
    filled: open.filter((index) => grid.cells[index] !== '').length,
    averageLength: slots.length ? letters / slots.length : 0,
    lengths: [...byLength].map(([length, count]) => ({ length, count })).sort((a, b) => a.length - b.length),
    duplicates: [...byAnswer].flatMap(([answer, found]) => (found.length > 1 ? [{ answer, slots: found }] : [])),
    twoLetter: slots.filter((slot) => slot.cells.length === 2),
    unchecked: open.filter((index) => !slotAt.across[index] || !slotAt.down[index]),
    divided: open.length > 0 && reachable(grid, open[0]) < open.length,
  }
}

/** How many open squares can be walked to from this one. */
function reachable({ width, cells }: Grid, start: number): number {
  const seen = new Set([start])
  // A Set visits members added while it is being walked, so it is its own queue.
  for (const index of seen) {
    const column = index % width
    const neighbours = [index - width, index + width]
    if (column > 0) neighbours.push(index - 1)
    if (column < width - 1) neighbours.push(index + 1)
    for (const next of neighbours) {
      if (cells[next] !== undefined && cells[next] !== BLOCK) seen.add(next)
    }
  }
  return seen.size
}
