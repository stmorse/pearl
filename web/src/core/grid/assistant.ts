import type { FillEngine } from '../engine/client.ts'
import type { Analysis, FillFailure, SlotReport } from '../engine/protocol.ts'
import { gridText } from '../engine/wire.ts'
import type { Manifest } from '../data/manifest.ts'
import { Latest } from '../latest.ts'
import { createStore, type Store } from '../store.ts'
import { type Area, areaSquares } from './area.ts'
import { change } from './editing.ts'
import type { Editor } from './editor.ts'
import { type Grid, layoutOf, type Slot, withCells } from './grid.ts'

export type EngineStatus =
  | { state: 'idle' | 'loading' }
  | { state: 'ready'; words: number; list: string }
  /** This copy of the site has no wordlist to work from. */
  | { state: 'absent' }
  | { state: 'failed'; reason: string }

export type FillState =
  | { state: 'idle' }
  | { state: 'running'; area: Area | null }
  /** A fill to accept or not. `letters` holds only what it would add. */
  | { state: 'proposed'; area: Area | null; letters: ReadonlyMap<number, string>; rest: 'fillable' | 'stuck' | 'unknown' }
  | { state: 'none'; area: Area | null; reason: FillFailure; minScore: number }

export interface AssistantState {
  engine: EngineStatus
  /** The lowest score to use. Null while the field is empty: use everything. */
  minScore: number | null
  /** What to fill. Null: the whole grid. */
  area: Area | null
  /** The latest word on the grid. May briefly lag behind it. */
  analysis: (Analysis & { grid: Grid }) | null
  fill: FillState
}

export const FILL_LIMIT_MS = 30_000

/** Watches the grid and helps fill it. */
export interface Assistant {
  state: Store<AssistantState>
  /** Load the engine, if that hasn't happened. */
  start(): void
  setMinScore(score: number | null): void
  setArea(area: Area | null): void
  /** Look for a fill of `area`, or of the area now marked, or of everything. */
  fill(area?: Area | null): void
  stop(): void
  accept(): void
  discard(): void
}

interface Options {
  spawn: () => FillEngine
  manifest: () => Promise<Manifest>
  random?: () => number
}

const IDLE: FillState = { state: 'idle' }

export function createAssistant(editor: Editor, { spawn, manifest, random = Math.random }: Options): Assistant {
  const state = createStore<AssistantState>({
    engine: { state: 'idle' },
    minScore: 50,
    area: null,
    analysis: null,
    fill: IDLE,
  })
  const update = (part: Partial<AssistantState>) => state.set((before) => ({ ...before, ...part }))
  const latest = new Latest()
  /** The engine in use. Anything an earlier one still says is ignored. */
  let engine: FillEngine | null = null
  let { id, grid } = editor.state.get()

  editor.state.subscribe(() => {
    const now = editor.state.get()
    if (now.grid === grid) return
    const moved = now.id !== id
    ;({ id, grid } = now)
    if (moved) update({ area: null })
    settle()
  })

  /** The question has changed: drop any fill for the old one and look again. */
  function settle(): void {
    if (state.get().fill.state === 'running') restart()
    else analyze()
    if (state.get().fill !== IDLE) update({ fill: IDLE })
  }

  function question() {
    return { width: grid.width, cells: gridText(grid), minScore: state.get().minScore ?? 0 }
  }

  function start(): void {
    const { state: now } = state.get().engine
    if (now === 'idle' || now === 'failed' || now === 'absent') void connect()
  }

  /** Nothing can interrupt the engine, so stopping it means starting a new one. */
  function restart(): void {
    engine?.dispose()
    engine = null
    void connect()
  }

  async function connect(): Promise<void> {
    update({ engine: { state: 'loading' } })
    let mine: FillEngine | null = null
    try {
      const [list] = (await manifest()).wordlists
      if (!list) return update({ engine: { state: 'absent' } })
      if (engine) return // Another connect got here first.
      mine = engine = spawn()
      const words = await mine.load(list.url)
      if (engine !== mine) return
      update({ engine: { state: 'ready', words, list: list.name } })
      analyze()
    } catch (error) {
      if (mine === engine) fail(error)
    }
  }

  function fail(error: unknown): void {
    engine?.dispose()
    engine = null
    const reason = error instanceof Error ? error.message : String(error)
    update({ engine: { state: 'failed', reason }, fill: IDLE })
  }

  function analyze(): void {
    const mine = engine
    if (!mine || state.get().engine.state !== 'ready') return
    const asked = { grid, minScore: state.get().minScore }
    latest
      .run(() => mine.analyze(question()))
      .then(
        (analysis) => {
          const current = asked.grid === grid && asked.minScore === state.get().minScore
          if (analysis && current && engine === mine) update({ analysis: { ...analysis, grid } })
        },
        (error) => engine === mine && fail(error),
      )
  }

  return {
    state,
    start,

    setMinScore(score) {
      const minScore = score === null ? null : Math.min(Math.max(Math.round(score), 0), 100)
      if (minScore === state.get().minScore) return
      update({ minScore })
      settle()
    },

    setArea: (area) => update({ area }),

    fill(area = state.get().area) {
      const mine = engine
      if (!mine || state.get().engine.state !== 'ready' || state.get().fill.state === 'running') return
      const asked = question()
      const before = grid
      const squares = area && areaSquares(grid, area)
      const running: FillState = { state: 'running', area }
      update({ fill: running })
      mine
        .fill({
          ...asked,
          area: squares && grid.cells.map((_, index) => (squares.has(index) ? '1' : '0')).join(''),
          seed: Math.floor(random() * 2 ** 32),
          limitMs: FILL_LIMIT_MS,
        })
        .then(
          (result) => {
            if (state.get().fill !== running) return
            if (result.state !== 'filled') {
              return update({ fill: { state: 'none', area, reason: result.state, minScore: asked.minScore } })
            }
            const letters = new Map<number, string>()
            before.cells.forEach((cell, index) => {
              if (cell === '' && result.cells[index] !== '.') letters.set(index, result.cells[index])
            })
            update({ fill: { state: 'proposed', area, letters, rest: result.rest } })
          },
          (error) => engine === mine && fail(error),
        )
    },

    stop() {
      if (state.get().fill.state !== 'running') return
      update({ fill: IDLE })
      restart()
    },

    accept() {
      const { fill } = state.get()
      if (fill.state !== 'proposed') return
      // Changing the grid is what clears the proposal; see `settle`.
      editor.apply((editing) => change(editing, withCells(editing.grid, fill.letters)))
      if (fill.area) update({ area: null })
    },

    discard: () => update({ fill: IDLE }),
  }
}

/** What the analysis says of a slot, if it still has the same squares as when it was made. */
export function reportOn(analysis: AssistantState['analysis'], slot: Slot): SlotReport | null {
  if (!analysis) return null
  const { slots } = layoutOf(analysis.grid)
  const at = slots.findIndex(
    ({ direction, cells }) => direction === slot.direction && cells[0] === slot.cells[0] && cells.length === slot.cells.length,
  )
  return analysis.slots[at] ?? null
}
