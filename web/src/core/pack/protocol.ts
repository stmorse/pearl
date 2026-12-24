import type { PackSource } from '../data/manifest.ts'
import type { AnswerHistory, ClueQuery, ClueResult, PackStatus } from './types.ts'

export interface PackMethods {
  /** Take the pack over from any other tab and open it. The outcome arrives as a status notice. */
  connect: { params: PackSource; result: void }
  searchClues: { params: ClueQuery; result: ClueResult }
  history: { params: string; result: AnswerHistory | null }
}

/** The worker reports every change of state this way, including losing the pack to another tab. */
export type PackNotice = PackStatus
