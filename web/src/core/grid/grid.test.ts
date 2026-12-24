import { describe, expect, it } from 'vitest'
import {
  backspace,
  clear,
  clearLetters,
  currentSlot,
  type Editing,
  move,
  pick,
  redo,
  startEditing,
  step,
  toEnd,
  toggleBlock,
  turn,
  type,
  undo,
} from './editing.ts'
import { type Grid, layoutOf, slotName, slotText } from './grid.ts'
import { gridStats } from './stats.ts'

/** A grid from rows of text: `#` for a block, `.` for an empty square. */
function grid(...rows: string[]): Grid {
  const cells = [...rows.join('')].map((cell) => (cell === '.' ? '' : cell))
  return { width: rows[0].length, height: rows.length, cells }
}

function show({ width, cells }: Grid): string[] {
  const text = cells.map((cell) => cell || '.').join('')
  return Array.from({ length: cells.length / width }, (_, y) => text.slice(y * width, (y + 1) * width))
}

const write = (state: Editing, word: string) => [...word].reduce(type, state)

describe('layout', () => {
  it('numbers squares in reading order, sharing a number between directions', () => {
    const { numbers, slots } = layoutOf(grid('#AB', 'CDE', 'FG#'))
    expect(numbers).toEqual([0, 1, 2, 3, 0, 0, 4, 0, 0])
    expect(slots.map(slotName)).toEqual(['1 Across', '3 Across', '4 Across', '1 Down', '2 Down', '3 Down'])
  })

  it('does not count a lone square as a slot', () => {
    const { numbers, slots, slotAt } = layoutOf(grid('A#B', '###', 'CDE'))
    expect(numbers).toEqual([0, 0, 0, 0, 0, 0, 1, 0, 0])
    expect(slots).toHaveLength(1)
    expect(slotAt.across[0]).toBeUndefined()
    expect(slotAt.across[8]).toBe(slots[0])
  })

  it('shows empty squares as ?', () => {
    const cat = grid('C.T')
    expect(slotText(cat, layoutOf(cat).slots[0])).toBe('C?T')
  })
})

describe('typing', () => {
  it('fills along the slot and stops at its end', () => {
    const state = write(startEditing(grid('...#.')), 'ABCD')
    expect(show(state.grid)).toEqual(['ABD#.'])
    expect(state.cursor).toBe(2)
  })

  it('goes down after turning', () => {
    const state = write(turn(startEditing(grid('..', '..'))), 'AB')
    expect(show(state.grid)).toEqual(['A.', 'B.'])
  })

  it('leaves blocks alone', () => {
    const state = startEditing(grid('#..'))
    expect(type(state, 'A')).toBe(state)
    expect(backspace(state)).toBe(state)
    expect(clear(state)).toBe(state)
  })

  it('backspace clears the letter here, else the one before', () => {
    let state = toEnd(startEditing(grid('AB.')), 'last')
    state = backspace(state)
    expect([show(state.grid), state.cursor]).toEqual([['A..'], 1])
    state = backspace(state)
    expect([show(state.grid), state.cursor]).toEqual([['...'], 0])
    expect(backspace(state)).toBe(state)
  })

  it('backspace does not cross a block', () => {
    const state = { ...startEditing(grid('A#.')), cursor: 2 }
    expect(backspace(state)).toBe(state)
  })

  it('records nothing when a letter is retyped', () => {
    const state = type(startEditing(grid('AB')), 'A')
    expect(state).toMatchObject({ cursor: 1, past: [] })
  })
})

describe('blocks', () => {
  it('come in symmetric pairs, both ways', () => {
    const start = startEditing(grid('...', '...', '...'))
    const on = toggleBlock(start, 1)
    expect(show(on.grid)).toEqual(['.#.', '...', '.#.'])
    expect(show(toggleBlock(on, 7).grid)).toEqual(['...', '...', '...'])
    expect(show(toggleBlock(start, 4).grid)).toEqual(['...', '.#.', '...'])
  })

  it('come one at a time when symmetry is off', () => {
    expect(show(toggleBlock(startEditing(grid('...'), false), 0).grid)).toEqual(['#..'])
  })

  it('keep a letter opposite when only one side was a block', () => {
    expect(show(toggleBlock(startEditing(grid('#.A')), 0).grid)).toEqual(['..A'])
  })
})

describe('undo', () => {
  it('steps back and forward, bringing the cursor along', () => {
    const typed = write(startEditing(grid('...')), 'AB')
    const back = undo(typed)
    expect([show(back.grid), back.cursor]).toEqual([['A..'], 1])
    expect(show(redo(back).grid)).toEqual(['AB.'])
    expect(undo(undo(back))).toMatchObject({ cursor: 0, past: [] })
  })

  it('drops what was undone once something new is typed', () => {
    const state = type(undo(write(startEditing(grid('...')), 'AB')), 'X')
    expect(show(state.grid)).toEqual(['AX.'])
    expect(redo(state)).toBe(state)
  })

  it('covers clearing the letters', () => {
    const cleared = clearLetters(startEditing(grid('A#B')))
    expect(show(cleared.grid)).toEqual(['.#.'])
    expect(show(undo(cleared).grid)).toEqual(['A#B'])
    expect(clearLetters(cleared)).toBe(cleared)
  })
})

describe('moving', () => {
  it('goes over blocks and stops at the edges', () => {
    const state = startEditing(grid('.#.', '...'))
    expect(move(state, 1, 0).cursor).toBe(1)
    expect(move(state, -1, 0)).toBe(state)
    expect(move(move(state, 0, 1), 0, 1).cursor).toBe(3)
  })

  it('switches direction when the same square is picked again', () => {
    const state = startEditing(grid('..', '..'))
    expect(pick(state, 0).direction).toBe('down')
    expect(pick(state, 1)).toMatchObject({ cursor: 1, direction: 'across' })
  })

  it('switches direction when only the other way has a slot', () => {
    expect(pick(startEditing(grid('..#', '##.', '...')), 5).direction).toBe('down')
  })

  it('steps through acrosses then downs, to the first empty square', () => {
    let state: Editing | null = startEditing(grid('AB', 'C.'))
    const visited: string[] = []
    while ((state = step(state, 1))) visited.push(`${slotName(currentSlot(state)!)} @${state.cursor}`)
    expect(visited).toEqual(['3 Across @3', '1 Down @0', '2 Down @3'])
    expect(step(startEditing(grid('AB', 'C.')), -1)).toBeNull()
  })

  it('steps off a block to the nearest slot', () => {
    const state = { ...startEditing(grid('..', '##', '..')), cursor: 2 }
    expect(step(state, 1)?.cursor).toBe(4)
    expect(step(state, -1)?.cursor).toBe(0)
  })
})

describe('stats', () => {
  it('counts words, blocks and lengths', () => {
    const stats = gridStats(grid('#AB', 'CDE', 'F.#'))
    expect(stats).toMatchObject({ words: 6, blocks: 2, open: 7, filled: 6, duplicates: [], unchecked: [], divided: false })
    expect(stats.lengths).toEqual([
      { length: 2, count: 4 },
      { length: 3, count: 2 },
    ])
    expect(stats.averageLength).toBeCloseTo(14 / 6)
    expect(stats.twoLetter).toHaveLength(4)
  })

  it('finds finished entries that repeat, but not unfinished ones', () => {
    const { duplicates } = gridStats(grid('ABA', '###', 'ABA', '###', 'A.A', '###', 'A.A'))
    expect(duplicates.map(({ answer, slots }) => [answer, slots.map(slotName)])).toEqual([
      ['ABA', ['1 Across', '2 Across']],
    ])
  })

  it('finds unchecked squares and a divided grid', () => {
    expect(gridStats(grid('...', '###', '...'))).toMatchObject({ unchecked: [0, 1, 2, 6, 7, 8], divided: true })
    // Touching only at the row wrap is not touching.
    expect(gridStats(grid('#.', '.#')).divided).toBe(true)
  })

  it('copes with a grid that is all blocks', () => {
    expect(gridStats(grid('##'))).toMatchObject({ words: 0, averageLength: 0, divided: false })
  })
})
