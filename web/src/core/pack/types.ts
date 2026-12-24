import type { Usage } from '../words/types.ts'

export interface PackInfo {
  puzzles: number
  /** YYYY-MM-DD */
  firstDate: string
  lastDate: string
}

export interface PastClue {
  text: string
  /** Every date it ran with this answer, newest first. */
  dates: string[]
}

export interface AnswerHistory {
  answer: string
  usage: Usage
  /** Most repeated first, then most recent. */
  clues: PastClue[]
}

export interface ClueQuery {
  text: string
  minLength: number | null
  maxLength: number | null
  limit: number
}

export interface ClueMatch {
  answer: string
  /** How many times this answer ran with a matching clue. */
  uses: number
  /** How many different clue texts matched. */
  distinct: number
  /** The most repeated of them. */
  clues: { text: string; uses: number }[]
}

export type ClueResult = { state: 'empty' } | { state: 'found'; total: number; rows: ClueMatch[] }

export type PackStatus =
  | { state: 'idle' }
  /** This copy of the site has no puzzle pack. */
  | { state: 'absent' }
  /** `loaded` is the share copied so far (0 to 1), or null if the pack is already stored. */
  | { state: 'connecting'; loaded: number | null }
  | { state: 'ready'; info: PackInfo }
  /** Another tab is using the pack. */
  | { state: 'elsewhere' }
  | { state: 'failed'; reason: string }
