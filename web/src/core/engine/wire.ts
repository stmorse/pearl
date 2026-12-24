// Turning what the WASM engine says into what the app uses, and back.

import { BLOCK, type Grid } from '../grid/grid.ts'
import { parseWordlist } from '../words/parse.ts'
import type { Analysis, FillFailure, FillResult } from './protocol.ts'

/** Longer entries fit no grid pearl makes, and would only take up memory. */
const LONGEST = 21

export function engineWordlist(text: string): string {
  const lines: string[] = []
  for (const [word, score] of parseWordlist(text)) {
    if (word.length <= LONGEST && score >= 0) lines.push(`${word.toLowerCase()};${score}`)
  }
  return lines.join('\n')
}

export function gridText(grid: Grid): string {
  return grid.cells.map((cell) => (cell === BLOCK ? '#' : cell === '' ? '.' : cell[0].toLowerCase())).join('')
}

/** As written by `analysis_json` in engine/src/lib.rs. */
interface RawAnalysis {
  letters: number[]
  slots: { count: number; dead: boolean; score: number | null; best: [string, number, number | null][] }[]
}

export function readAnalysis(json: string): Analysis {
  const { letters, slots } = JSON.parse(json) as RawAnalysis
  return {
    letters,
    slots: slots.map((slot) => ({
      ...slot,
      best: slot.best.map(([word, score, leaves]) => ({ word: word.toUpperCase(), score, leaves })),
    })),
  }
}

const REST = { filled: 'fillable', 'rest-stuck': 'stuck', 'rest-unknown': 'unknown' } as const

export function readFill(text: string): FillResult {
  const [outcome, cells] = text.split(' ')
  if (cells === undefined) return { state: outcome as FillFailure }
  return { state: 'filled', cells: cells.toUpperCase(), rest: REST[outcome as keyof typeof REST] }
}
