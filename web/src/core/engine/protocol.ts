// The message protocol between the page and the engine worker.
//
// This file is the engine interface as the rest of the app sees it. Adding an
// engine capability means adding a method here, implementing it in the worker,
// and exposing it on EngineClient. Nothing else in the app touches WASM.

import type { Impl, Request } from '../worker/protocol.ts'

/** A grid, and the lowest score a word may have to be used in it. */
export interface GridQuestion {
  width: number
  /** One character per square: `#`, `.` for empty, or a lowercase letter. */
  cells: string
  minScore: number
}

export interface Candidate {
  word: string
  score: number
  /** The fewest words this would leave any crossing entry. Null: none is still open. */
  leaves: number | null
}

export interface SlotReport {
  /** How many words fit, given what fits in the entries that cross it. */
  count: number
  /** Nothing fits. */
  dead: boolean
  /** A finished entry's score. Null if unfinished, or not in the wordlist. */
  score: number | null
  /** The best of the words that fit, best first. */
  best: Candidate[]
}

export interface Analysis {
  /** In the order of `layoutOf(grid).slots`. */
  slots: SlotReport[]
  /** How many letters could still go in each empty square. 26 for the others. */
  letters: number[]
}

export type FillFailure = 'impossible' | 'out-of-time' | 'nothing-to-fill'

export type FillResult =
  | {
      state: 'filled'
      cells: string
      /** After filling an area: whether what is outside it can still be filled. */
      rest: 'fillable' | 'stuck' | 'unknown'
    }
  | { state: FillFailure }

export interface FillQuestion extends GridQuestion {
  /** `1` for each square to fill, `0` for the rest. Null: the whole grid. */
  area: string | null
  /** Different seeds give different fills. */
  seed: number
  limitMs: number
}

/** Every call the engine supports: its parameters and what it returns. */
export interface EngineMethods {
  /** Read a wordlist. Must finish before anything else is asked. Returns how many words it has. */
  load: { params: { list: string }; result: number }
  analyze: { params: GridQuestion; result: Analysis }
  /** Runs until done or out of time: only stopping the worker interrupts it. */
  fill: { params: FillQuestion; result: FillResult }
}

export type EngineRequest = Request<EngineMethods>

/** The engine's functions, as the worker calls them once WASM is loaded. */
export type EngineImpl = Impl<EngineMethods>
