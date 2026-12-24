// What each key and click does to a grid. Every function takes the current
// state and returns the next one, or the same object if nothing happened.

import { BLOCK, type Direction, emptyGrid, type Grid, layoutOf, mirrored, type Slot, withCells } from './grid.ts'

interface Snapshot {
  grid: Grid
  cursor: number
}

export interface Editing {
  grid: Grid
  /** Whether placing a block also places the one opposite. */
  symmetric: boolean
  /** The selected square, which may be a block. */
  cursor: number
  direction: Direction
  past: readonly Snapshot[]
  future: readonly Snapshot[]
}

const UNDO_LIMIT = 1000

export function startEditing(grid: Grid = emptyGrid(15), symmetric = true): Editing {
  return { grid, symmetric, cursor: 0, direction: 'across', past: [], future: [] }
}

/** Put a new grid in place as one step that can be undone. */
export function change(state: Editing, grid: Grid, cursor = state.cursor): Editing {
  const past = [...state.past, { grid: state.grid, cursor: state.cursor }].slice(-UNDO_LIMIT)
  return { ...state, grid, cursor, past, future: [] }
}

export function undo(state: Editing): Editing {
  const last = state.past.at(-1)
  if (!last) return state
  const future = [{ grid: state.grid, cursor: state.cursor }, ...state.future]
  return { ...state, ...last, past: state.past.slice(0, -1), future }
}

export function redo(state: Editing): Editing {
  const [next, ...future] = state.future
  if (!next) return state
  return { ...state, ...next, past: [...state.past, { grid: state.grid, cursor: state.cursor }], future }
}

export function currentSlot({ grid, cursor, direction }: Editing): Slot | undefined {
  return layoutOf(grid).slotAt[direction][cursor]
}

const other = (direction: Direction): Direction => (direction === 'across' ? 'down' : 'across')

export function turn(state: Editing): Editing {
  return { ...state, direction: other(state.direction) }
}

/** Select a square. Selecting the current one again switches direction. */
export function pick(state: Editing, index: number): Editing {
  if (index === state.cursor) return turn(state)
  const { slotAt } = layoutOf(state.grid)
  const onlyOther = !slotAt[state.direction][index] && slotAt[other(state.direction)][index]
  return { ...state, cursor: index, direction: onlyOther ? other(state.direction) : state.direction }
}

/** Move one square, onto blocks too, stopping at the edges. */
export function move(state: Editing, dx: number, dy: number): Editing {
  const { width, height } = state.grid
  const x = Math.min(Math.max((state.cursor % width) + dx, 0), width - 1)
  const y = Math.min(Math.max(Math.floor(state.cursor / width) + dy, 0), height - 1)
  const cursor = y * width + x
  return cursor === state.cursor ? state : { ...state, cursor }
}

/** The next square along the current slot, or the same one at its end. */
function along(state: Editing, step: 1 | -1): number {
  const cells = currentSlot(state)?.cells ?? []
  return cells[cells.indexOf(state.cursor) + step] ?? state.cursor
}

export function type(state: Editing, letter: string): Editing {
  const { grid, cursor } = state
  if (grid.cells[cursor] === BLOCK) return state
  const next = along(state, 1)
  if (grid.cells[cursor] === letter) return next === cursor ? state : { ...state, cursor: next }
  return change(state, withCells(grid, [[cursor, letter]]), next)
}

function clearAt(state: Editing, index: number): Editing {
  const cell = state.grid.cells[index]
  if (cell !== '' && cell !== BLOCK) return change(state, withCells(state.grid, [[index, '']]), index)
  return index === state.cursor ? state : { ...state, cursor: index }
}

/** Delete the letter here. */
export function clear(state: Editing): Editing {
  return clearAt(state, state.cursor)
}

/** Delete the letter here or, if there is none, the one before. */
export function backspace(state: Editing): Editing {
  const here = state.grid.cells[state.cursor]
  return clearAt(state, here === '' ? along(state, -1) : state.cursor)
}

/** Go to the first or last square of the slot. */
export function toEnd(state: Editing, end: 'first' | 'last'): Editing {
  const cursor = currentSlot(state)?.cells.at(end === 'first' ? 0 : -1)
  return cursor === undefined ? state : { ...state, cursor }
}

/** Turn a block on or off, along with the one opposite if the grid is symmetric. */
export function toggleBlock(state: Editing, index = state.cursor): Editing {
  const { grid, symmetric } = state
  const on = grid.cells[index] !== BLOCK
  const squares = symmetric ? [index, mirrored(grid, index)] : [index]
  // Turning a block off must not wipe a letter opposite it.
  const changing = squares.filter((square) => (grid.cells[square] === BLOCK) !== on)
  return change(state, withCells(grid, changing.map((square) => [square, on ? BLOCK : ''])), index)
}

/** Empty every square but keep the blocks. */
export function clearLetters(state: Editing): Editing {
  const { grid } = state
  if (grid.cells.every((cell) => cell === '' || cell === BLOCK)) return state
  return change(state, { ...grid, cells: grid.cells.map((cell) => (cell === BLOCK ? BLOCK : '')) })
}

/** Write a word into a slot, as one step. */
export function place(state: Editing, slot: Slot, word: string): Editing {
  const letters = slot.cells.map((index, i) => [index, word[i]] as const)
  if (letters.every(([index, letter]) => state.grid.cells[index] === letter)) return state
  return change(state, withCells(state.grid, letters))
}

/** Go to a slot's first empty square, or its start if it is full. */
export function goTo(state: Editing, slot: Slot): Editing {
  const cursor = slot.cells.find((index) => state.grid.cells[index] === '') ?? slot.cells[0]
  return { ...state, cursor, direction: slot.direction }
}

/**
 * The slot before or after the current one: all the acrosses, then all the
 * downs. Null past either end.
 */
export function step(state: Editing, by: 1 | -1): Editing | null {
  const { slots } = layoutOf(state.grid)
  const here = currentSlot(state)
  let target: Slot | undefined
  if (here) {
    target = slots[slots.indexOf(here) + by]
  } else {
    // On a block, or a square with no slot this way: the nearest one that is.
    const sameWay = slots.filter((slot) => slot.direction === state.direction)
    target =
      by === 1
        ? sameWay.find((slot) => slot.cells[0] > state.cursor)
        : sameWay.findLast((slot) => slot.cells[0] < state.cursor)
  }
  return target ? goTo(state, target) : null
}
