import { plural } from '../plural.ts'
import { writeIpuz } from './ipuz.ts'
import { writePuz } from './puz.ts'
import { entries, type Puzzle } from './puzzle.ts'

export type Format = 'puz' | 'ipuz'

export type Export =
  | { ok: true; name: string; type: string; content: Uint8Array<ArrayBuffer> | string; notes: string[] }
  | { ok: false; reason: string }

/** Make a file of a puzzle, with a note of anything about it the user may not expect. */
export function exportPuzzle(puzzle: Puzzle, format: Format, year = new Date().getFullYear()): Export {
  const name = `${fileName(puzzle)}.${format}`
  const empty = puzzle.grid.cells.filter((cell) => cell === '').length
  const all = entries(puzzle)
  if (all.length === 0) return { ok: false, reason: 'There is nothing to export: the grid has no entries.' }

  const notes: string[] = []
  if (empty > 0) notes.push(`${plural(empty, 'square')} still empty.`)
  const missing = all.filter(({ clue }) => clue === '').length
  if (missing > 0) notes.push(`${plural(missing, 'clue')} missing.`)

  if (format === 'ipuz') return { ok: true, name, type: 'application/json', content: writeIpuz(puzzle, year), notes }

  if (empty > 0) {
    return {
      ok: false,
      reason: `A .puz file needs a finished grid, and ${plural(empty, 'square is', 'squares are')} empty. An .ipuz file does not.`,
    }
  }
  const { bytes, lost } = writePuz(puzzle, year)
  if (lost.length > 0) notes.push(`The .puz format has no ${lost.join(' ')} so ? was written instead.`)
  return { ok: true, name, type: 'application/x-crossword', content: bytes, notes }
}

function fileName({ title, grid }: Puzzle): string {
  const plain = title
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replaceAll(' ', '-')
    .slice(0, 60)
  return plain || `puzzle-${grid.width}x${grid.height}`
}
