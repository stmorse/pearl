import { expect, it } from 'vitest'
import { toggleBlock, turn, type, undo } from './editing.ts'
import { createEditor } from './editor.ts'
import { type KeyValues, Library, memoryStorage } from './library.ts'

let ids = 0
let clock = 0
const options = { newId: () => `p${++ids}`, now: () => new Date(Date.UTC(2026, 0, 1, 0, 0, clock++)) }
const start = (storage: KeyValues) => createEditor(new Library(storage), options)

it('keeps nothing until something changes, then comes back after a reload', () => {
  const storage = memoryStorage()
  const editor = start(storage)
  editor.apply(turn)
  expect([storage.length, editor.state.get().saving]).toEqual([0, 'new'])

  editor.apply((state) => type(state, 'A'))
  editor.rename('Trees')
  editor.setSymmetric(false)
  const back = start(storage).state.get()
  expect(back).toMatchObject({ id: editor.state.get().id, title: 'Trees', symmetric: false, saving: 'saved' })
  expect(back.grid).toEqual(editor.state.get().grid)
})

it('opens, lists and deletes puzzles', () => {
  const storage = memoryStorage()
  const editor = start(storage)
  editor.rename('First')
  const first = editor.state.get().id
  editor.create(21)
  expect(editor.state.get().grid.width).toBe(21)
  editor.rename('Second')
  expect(editor.state.get().puzzles.map(({ title }) => title)).toEqual(['Second', 'First'])

  editor.open(first)
  expect(start(storage).state.get().title).toBe('First')
  editor.remove()
  expect(editor.state.get()).toMatchObject({ title: 'Second', puzzles: [{ title: 'Second' }] })
  editor.remove()
  expect(editor.state.get()).toMatchObject({ title: '', saving: 'new', puzzles: [] })
})

it('says so when the browser will not save, and keeps the work on screen', () => {
  const storage = memoryStorage()
  storage.setItem = () => {
    throw new Error('full')
  }
  const editor = start(storage)
  editor.apply((state) => type(state, 'A'))
  expect(editor.state.get()).toMatchObject({ saving: 'failed' })
  expect(editor.state.get().grid.cells[0]).toBe('A')
})

it('adds a puzzle from a file beside the others', () => {
  const storage = memoryStorage()
  const editor = start(storage)
  editor.rename('Mine')
  editor.add({ title: 'Theirs', author: 'Bo', clues: { AB: 'x' }, grid: { width: 2, height: 2, cells: ['A', 'B', '#', ''] } })
  expect(start(storage).state.get()).toMatchObject({ title: 'Theirs', author: 'Bo', clues: { AB: 'x' }, symmetric: false })
  expect(editor.state.get().puzzles.map(({ title }) => title)).toEqual(['Theirs', 'Mine'])
})

it('ignores stored puzzles it cannot read', () => {
  const storage = memoryStorage()
  storage.setItem('pearl.puzzle.bad', '{')
  storage.setItem('pearl.puzzle.newer', JSON.stringify({ format: 2 }))
  storage.setItem('pearl.puzzle.short', JSON.stringify({ format: 1, title: '', updated: '', width: 2, height: 2, cells: [''] }))
  storage.setItem('pearl.last-puzzle', 'bad')
  expect(start(storage).state.get()).toMatchObject({ saving: 'new', puzzles: [] })
})

it('follows a change made in another tab, as one step that can be undone', () => {
  const storage = memoryStorage()
  const here = start(storage)
  here.apply((state) => type(state, 'A'))
  const there = start(storage)
  there.apply((state) => toggleBlock(state, 3))
  there.rename('Renamed')

  const { id } = here.state.get()
  here.changedElsewhere(`pearl.puzzle.${id}`)
  expect(here.state.get()).toMatchObject({ title: 'Renamed', grid: there.state.get().grid })
  here.apply(undo)
  expect(here.state.get().grid.cells.slice(0, 4)).toEqual(['A', '', '', ''])
})

it('keeps clues by answer, so they survive the word being taken out', () => {
  const storage = memoryStorage()
  const editor = start(storage)
  editor.setAuthor('Ann')
  editor.setClue('CAT', 'Pet')
  editor.setClue('DOG', 'Best friend')
  editor.setClue('DOG', '')
  editor.apply((state) => type(state, 'C'))
  expect(start(storage).state.get()).toMatchObject({ author: 'Ann', clues: { CAT: 'Pet' } })
  expect(start(storage).state.get().clues).not.toHaveProperty('DOG')
  editor.create(15)
  expect(editor.state.get()).toMatchObject({ author: 'Ann', clues: {} })
})

it('opens puzzles saved before there were clues', () => {
  const storage = memoryStorage()
  const old = { format: 1, title: 'Old', symmetric: true, updated: '2026-01-01', width: 2, height: 1, cells: ['A', ''] }
  storage.setItem('pearl.puzzle.old', JSON.stringify(old))
  expect(start(storage).state.get()).toMatchObject({ title: 'Old', author: '', clues: {} })
})
