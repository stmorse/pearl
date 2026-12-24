import { expect, it } from 'vitest'
import type { FillEngine } from '../engine/client.ts'
import type { Analysis, FillQuestion, FillResult, GridQuestion } from '../engine/protocol.ts'
import { areaSquares, stretch } from './area.ts'
import { createAssistant, reportOn } from './assistant.ts'
import { move, place, toggleBlock, type, undo } from './editing.ts'
import { createEditor } from './editor.ts'
import { layoutOf } from './grid.ts'
import { Library, memoryStorage } from './library.ts'

const report = (count: number) => ({ count, dead: count === 0, score: null, best: [] })

/** An engine that answers when told to. */
class FakeEngine implements FillEngine {
  disposed = false
  analyzed: GridQuestion[] = []
  fills: { question: FillQuestion; reply: (result: FillResult) => void; fail: (error: Error) => void }[] = []

  load = async () => 1000
  analyze = async (question: GridQuestion): Promise<Analysis> => {
    this.analyzed.push(question)
    return { slots: [report(this.analyzed.length)], letters: [] }
  }
  fill = (question: FillQuestion) =>
    new Promise<FillResult>((reply, fail) => void this.fills.push({ question, reply, fail }))
  dispose = () => void (this.disposed = true)
}

const settled = () => new Promise((resolve) => setTimeout(resolve))

async function setUp({ lists = 1 } = {}) {
  const editor = createEditor(new Library(memoryStorage()), { newId: () => crypto.randomUUID() })
  const engines: FakeEngine[] = []
  const assistant = createAssistant(editor, {
    spawn: () => {
      engines.push(new FakeEngine())
      return engines.at(-1)!
    },
    manifest: async () => ({
      wordlists: Array.from({ length: lists }, (_, i) => ({ id: `${i}`, name: `List ${i}`, license: 'MIT', url: `/${i}` })),
      statsUrl: null,
      pack: null,
    }),
    random: () => 0.5,
  })
  assistant.start()
  await settled()
  return { editor, assistant, engines, now: () => assistant.state.get() }
}

const filled = (cells: string, rest: 'fillable' | 'stuck' = 'fillable'): FillResult => ({ state: 'filled', cells, rest })
/** The 15x15 grid with these letters first. */
const row = (letters: string) => letters + '.'.repeat(225 - letters.length)

it('looks at the grid once loaded, and again after each edit', async () => {
  const { editor, engines, now } = await setUp()
  expect(now().engine).toEqual({ state: 'ready', words: 1000, list: 'List 0' })
  editor.apply((state) => type(state, 'A'))
  await settled()
  expect(engines[0].analyzed.map(({ cells }) => cells[0])).toEqual(['.', 'a'])
  expect(now().analysis?.grid).toBe(editor.state.get().grid)

  editor.apply((state) => move(state, 0, 1))
  await settled()
  expect(engines[0].analyzed).toHaveLength(2)
})

it('skips grids overtaken by fast typing', async () => {
  const { editor, engines } = await setUp()
  for (const letter of 'ABCDE') editor.apply((state) => type(state, letter))
  await settled()
  expect(engines[0].analyzed.map(({ cells }) => cells.slice(0, 5))).toEqual(['.....', 'a....', 'abcde'])
})

it('proposes a fill without touching the grid, then writes it as one step', async () => {
  const { editor, assistant, engines, now } = await setUp()
  editor.apply((state) => type(state, 'A'))
  const before = editor.state.get().grid
  assistant.fill()
  engines[0].fills[0].reply(filled(row('ABC')))
  await settled()
  expect(now().fill).toMatchObject({ state: 'proposed', letters: new Map([[1, 'B'], [2, 'C']]) })
  expect(editor.state.get().grid).toBe(before)

  assistant.accept()
  expect(editor.state.get().grid.cells.slice(0, 4)).toEqual(['A', 'B', 'C', ''])
  expect(now().fill.state).toBe('idle')
  editor.apply(undo)
  expect(editor.state.get().grid).toBe(before)
})

it('drops a proposal when the grid or the score changes, but not when the cursor moves', async () => {
  const { editor, assistant, engines, now } = await setUp()
  const propose = async () => {
    assistant.fill()
    engines[0].fills.at(-1)!.reply(filled(row('AB')))
    await settled()
    expect(now().fill.state).toBe('proposed')
  }
  await propose()
  editor.apply((state) => move(state, 1, 0))
  expect(now().fill.state).toBe('proposed')
  editor.apply((state) => toggleBlock(state))
  expect(now().fill.state).toBe('idle')
  await propose()
  assistant.setMinScore(40)
  expect(now().fill.state).toBe('idle')
})

it('stops a running fill by replacing the engine, whether asked to or because of an edit', async () => {
  const { editor, assistant, engines, now } = await setUp()
  assistant.fill()
  assistant.stop()
  expect(engines[0].disposed).toBe(true)
  // A rejected call from the old engine must not look like a failure.
  engines[0].fills[0].fail(new Error('shut down'))
  await settled()
  expect(now()).toMatchObject({ engine: { state: 'ready' }, fill: { state: 'idle' } })

  assistant.fill()
  editor.apply((state) => type(state, 'Q'))
  await settled()
  expect(engines).toHaveLength(3)
  expect(engines[2].analyzed.at(-1)?.cells[0]).toBe('q')
  expect(now().fill.state).toBe('idle')
})

it('fills the marked area, and forgets the mark on another puzzle', async () => {
  const { editor, assistant, engines, now } = await setUp()
  assistant.setArea({ from: 16, to: 0 })
  assistant.fill()
  const { area } = engines[0].fills[0].question
  expect([area?.slice(0, 3), area?.slice(15, 18), area?.length]).toEqual(['110', '110', 225])
  engines[0].fills[0].reply({ state: 'nothing-to-fill' })
  await settled()
  expect(now().fill).toMatchObject({ state: 'none', reason: 'nothing-to-fill', minScore: 50 })
  editor.create(21)
  expect(now().area).toBeNull()
})

it('unmarks the area once its fill is accepted, but not if it is discarded', async () => {
  const { assistant, engines, now } = await setUp()
  assistant.setArea({ from: 0, to: 16 })
  for (const finish of [assistant.discard, assistant.accept]) {
    expect(now().area).not.toBeNull()
    assistant.fill()
    engines[0].fills.at(-1)!.reply(filled(row('AB')))
    await settled()
    finish()
  }
  expect(now().area).toBeNull()
})

it('reports a crash and can start again', async () => {
  const { assistant, engines, now } = await setUp()
  assistant.fill()
  engines[0].fills[0].fail(new Error('unreachable'))
  await settled()
  expect(now()).toMatchObject({ engine: { state: 'failed', reason: 'unreachable' }, fill: { state: 'idle' } })
  assistant.start()
  await settled()
  expect(now().engine.state).toBe('ready')
})

it('does without when there is no wordlist', async () => {
  const { assistant, engines, now } = await setUp({ lists: 0 })
  assistant.fill()
  expect(now()).toMatchObject({ engine: { state: 'absent' }, fill: { state: 'idle' } })
  expect(engines).toEqual([])
})

it('matches reports to slots by their squares', async () => {
  const { editor, now } = await setUp()
  const [first] = layoutOf(editor.state.get().grid).slots
  expect(reportOn(now().analysis, first)?.count).toBe(1)
  editor.apply((state) => toggleBlock(state, 5))
  const [shorter] = layoutOf(editor.state.get().grid).slots
  expect(reportOn(now().analysis, shorter)).toBeNull()
})

it('marks rectangles from any corner, within the grid', () => {
  const grid = { width: 3, height: 3, cells: Array(9).fill('') }
  expect([...areaSquares(grid, { from: 5, to: 1 })]).toEqual([1, 2, 4, 5])
  expect(stretch(grid, { from: 0, to: 2 }, 1, 1)).toEqual({ from: 0, to: 5 })
})

it('places a word as one step', async () => {
  const { editor } = await setUp()
  editor.apply((state) => toggleBlock(state, 3))
  const { grid } = editor.state.get()
  const [slot] = layoutOf(grid).slots
  editor.apply((state) => place(state, slot, 'CAT'))
  expect(editor.state.get().grid.cells.slice(0, 4)).toEqual(['C', 'A', 'T', '#'])
  const after = editor.state.get()
  editor.apply((state) => place(state, slot, 'CAT'))
  expect(editor.state.get()).toBe(after)
  editor.apply(undo)
  expect(editor.state.get().grid).toBe(grid)
})
