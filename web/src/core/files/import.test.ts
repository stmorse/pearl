import { describe, expect, it } from 'vitest'
import { importPuzzle } from './import.ts'
import { writeIpuz } from './ipuz.ts'
import { writePuz } from './puz.ts'
import type { Puzzle } from './puzzle.ts'

/** Made up for these tests. */
const PUZZLE: Puzzle = {
  title: 'Q&A <Test>',
  author: 'Ann Örst',
  grid: { width: 3, height: 4, cells: [...'TAPORENET#XI'] },
  clues: { TAP: 'Faucet &amp; such', ORE: 'Mined <b> "stuff"', NET: 'Goal', XI: 'Greek letter' },
}

const bytes = (text: string) => new TextEncoder().encode(text)
const read = (file: Uint8Array) => {
  const result = importPuzzle(file)
  if (!result.ok) throw new Error(result.reason)
  return result
}
const reasonFor = (file: Uint8Array) => {
  const result = importPuzzle(file)
  return result.ok ? null : result.reason
}
const ipuz = (changes: object) => bytes(JSON.stringify({ ...JSON.parse(writeIpuz(PUZZLE, 2026)), ...changes }))

describe('importing', () => {
  it('gets back what was exported, in either format', () => {
    expect(read(writePuz(PUZZLE, 2026).bytes)).toEqual({ ok: true, puzzle: PUZZLE, notes: [] })
    expect(read(bytes(writeIpuz(PUZZLE, 2026)))).toEqual({ ok: true, puzzle: PUZZLE, notes: [] })
    const unfinished = { ...PUZZLE, grid: { ...PUZZLE.grid, cells: PUZZLE.grid.cells.with(11, '') }, clues: { TAP: 'Faucet' } }
    expect(read(bytes(writeIpuz(unfinished, 2026)))).toEqual({ ok: true, puzzle: unfinished, notes: [] })
  })

  it('turns away other files', () => {
    expect(reasonFor(bytes('hello'))).toBe('This is not a .puz or .ipuz file.')
    expect(reasonFor(new Uint8Array())).toBe('This is not a .puz or .ipuz file.')
    expect(reasonFor(bytes('{"a": 1'))).toContain('damaged')
    expect(reasonFor(ipuz({ kind: ['http://ipuz.org/sudoku#1'] }))).toContain('not a crossword')
    expect(reasonFor(ipuz({ dimensions: { width: 900, height: 900 } }))).toContain('largest')
    expect(reasonFor(ipuz({ dimensions: { width: 4, height: 4 } }))).toContain('does not match')
  })
})

describe('.puz', () => {
  const file = () => writePuz(PUZZLE, 2026).bytes

  it('says so when it is cut short or locked', () => {
    for (const length of [20, 60, 90]) expect(reasonFor(file().subarray(0, length))).toMatch(/damaged/)
    const locked = file()
    locked[0x32] = 4
    expect(reasonFor(locked)).toContain('locked')
  })

  it('is not taken for .ipuz when its checksum starts with a brace', () => {
    const brace = file()
    brace[0] = '{'.charCodeAt(0)
    expect(read(brace).puzzle).toEqual(PUZZLE)
  })

  it('reads one with something in front, and UTF-8 in version 2', () => {
    expect(read(new Uint8Array([1, 2, 65, ...file()])).puzzle).toEqual(PUZZLE)
    const newer = file()
    newer[0x18] = '2'.charCodeAt(0)
    expect(read(newer).puzzle.author).toBe('Ann \uFFFDrst') // Still Latin-1 inside, so not valid UTF-8.
  })

  it('mentions rebus squares, circles and notes', () => {
    const plain = file()
    const section = (name: string, data: number[]) => [...bytes(name), data.length, 0, 0, 0, ...data, 0]
    const cells = (at: number, value: number) => Array.from({ length: 12 }, (_, i) => (i === at ? value : 0))
    const full = [...plain.subarray(0, -1), 72, 105, 0, ...section('GRBS', cells(1, 2)), ...section('GEXT', cells(2, 0x80))]
    const { puzzle, notes } = read(Uint8Array.from(full))
    expect(puzzle).toEqual(PUZZLE)
    expect(notes).toEqual(['1 rebus square kept only the first letter.', 'Circles left out.', 'The notepad was left out.'])
  })

  it('leaves out clues it cannot match to entries', () => {
    const odd = file()
    odd[0x2e] = 8
    const { puzzle, notes } = read(odd)
    expect(puzzle.clues).toEqual({})
    expect(notes).toEqual([expect.stringContaining('clues were left out')])
  })
})

describe('.ipuz', () => {
  it('reads the format’s other ways of writing things', () => {
    const file = {
      kind: 'http://ipuz.org/crossword/crypticcrossword#1',
      dimensions: { width: '3', height: '2' },
      block: 'X',
      empty: '-',
      puzzle: [[{ cell: 'A', style: { shapebg: 'circle' } }, 'B', 'X'], ['C', '-', null]],
      solution: [['É', { value: 'at' }, 'X'], ['b', '5', null]],
      clues: {
        'Across:Sideways': [{ number: 'A', clue: 'With <i>style</i> &#8212; &eacute;&bogus;' }, ['C', 'Not finished']],
        Down: [['A', 'A  gap'], ['Z', 'Nowhere']],
        Zones: [['A', 'Ignored']],
      },
    }
    expect(read(bytes(`ipuz(${JSON.stringify(file)})`))).toEqual({
      ok: true,
      puzzle: {
        title: '',
        author: '',
        grid: { width: 3, height: 2, cells: ['E', 'A', '#', 'B', '', '#'] },
        clues: { EA: 'With style — é&bogus;', EB: 'A gap' },
      },
      notes: [
        '1 rebus square kept only the first letter.',
        '1 square without a letter A–Z left empty.',
        'Squares missing from the grid became blocks.',
        'Circles and shading left out.',
        '1 clue left out: pearl keeps clues only for finished entries.',
        '1 clue left out: no entry starts where they belong.',
      ],
    })
  })

  it('opens a puzzle without a solution, and refuses bars', () => {
    const { puzzle, notes } = read(ipuz({ solution: undefined }))
    expect(puzzle.grid.cells.join('')).toBe('#')
    expect(notes[0]).toContain('no solution')
    const barred = [[{ cell: 1, style: { barred: 'L' } }, 2, 3], [4, 0, 0], [5, 0, 0], ['#', 6, 0]]
    expect(reasonFor(ipuz({ puzzle: barred }))).toContain('bars')
  })

  it('keeps one clue for an answer that appears twice', () => {
    const twice: Puzzle = { ...PUZZLE, grid: { width: 2, height: 3, cells: [...'AB##AB'] }, clues: { AB: 'One' } }
    const file = JSON.parse(writeIpuz(twice, 2026))
    file.clues.Across[1][1] = 'Two'
    const { puzzle, notes } = read(bytes(JSON.stringify(file)))
    expect(puzzle.clues).toEqual({ AB: 'One' })
    expect(notes).toEqual([expect.stringContaining('appears twice')])
  })
})
