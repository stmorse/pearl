import { describe, expect, it } from 'vitest'
import { exportPuzzle } from './export.ts'
import { writeIpuz } from './ipuz.ts'
import { writePuz } from './puz.ts'
import type { Puzzle } from './puzzle.ts'

/** Made up for these tests: TAP / ORE / NET, with a block added below. */
const PUZZLE: Puzzle = {
  title: 'Q&A <Test>',
  author: 'Ann Örst',
  grid: { width: 3, height: 4, cells: [...'TAPORENET#XI'] },
  clues: { TAP: 'Faucet', ORE: 'Mined “stuff”…', NET: 'Goal & more', TON: 'A lot', XI: 'Greek letter' },
}

const latin1 = (bytes: Uint8Array) => String.fromCharCode(...bytes)

describe('.puz', () => {
  const { bytes, lost } = writePuz(PUZZLE, 2026)
  const strings = latin1(bytes.subarray(0x34 + 24)).split('\0')

  it('has the header, solution and blank progress grid', () => {
    expect(latin1(bytes.subarray(2, 14))).toBe('ACROSS&DOWN\0')
    expect([bytes[0x2c], bytes[0x2d], bytes[0x2e]]).toEqual([3, 4, 7])
    expect(latin1(bytes.subarray(0x34, 0x34 + 24))).toBe('TAPORENET.XI---------.--')
  })

  it('lists clues by number, across before down, in plain punctuation', () => {
    // 1A TAP, 1D TON, 2D AREX, 3D PETI, 4A ORE, 5A NET, 6A XI
    expect(strings).toEqual([
      'Q&A <Test>', 'Ann Örst', '© 2026 Ann Örst',
      'Faucet', 'A lot', '', '', 'Mined "stuff"...', 'Goal & more', 'Greek letter', '', '',
    ])
    expect(lost).toEqual([])
  })

  it('has the checksums readers verify', () => {
    // Confirmed by a separately written reader.
    const grid = { width: 5, height: 5, cells: [...'MAAM#AURA#STERNSOARE#ARMS'] }
    const clues = { MAAM: 'Polite “address” & more', AURA: 'Glow' }
    const file = writePuz({ title: 'Clue test', author: '', grid, clues }, 2026).bytes
    const hex = Array.from(file, (byte) => byte.toString(16).padStart(2, '0'))
    expect(hex.slice(0, 2).join('')).toBe('36b8')
    expect(hex.slice(0x0e, 0x18).join('')).toBe('008e4947132acf59b6e7')
  })

  it('replaces what Latin-1 lacks, and says what was lost', () => {
    const file = writePuz({ ...PUZZLE, title: 'Dvořák ☂\0em—dash' }, 2026)
    expect(latin1(file.bytes.subarray(0x34 + 24)).split('\0')[0]).toBe('Dvorák ? em--dash')
    expect(file.lost).toEqual(['☂'])
  })

  it('refuses an unfinished grid', () => {
    const grid = { ...PUZZLE.grid, cells: PUZZLE.grid.cells.with(0, '') }
    expect(() => writePuz({ ...PUZZLE, grid }, 2026)).toThrow('finished')
  })
})

describe('.ipuz', () => {
  it('writes numbers, solution and escaped clues', () => {
    expect(JSON.parse(writeIpuz(PUZZLE, 2026))).toEqual({
      version: 'http://ipuz.org/v2',
      kind: ['http://ipuz.org/crossword#1'],
      title: 'Q&amp;A &lt;Test&gt;',
      author: 'Ann Örst',
      copyright: '© 2026 Ann Örst',
      origin: 'pearl',
      dimensions: { width: 3, height: 4 },
      block: '#',
      empty: 0,
      puzzle: [[1, 2, 3], [4, 0, 0], [5, 0, 0], ['#', 6, 0]],
      solution: [['T', 'A', 'P'], ['O', 'R', 'E'], ['N', 'E', 'T'], ['#', 'X', 'I']],
      clues: {
        Across: [[1, 'Faucet'], [4, 'Mined “stuff”…'], [5, 'Goal &amp; more'], [6, 'Greek letter']],
        Down: [[1, 'A lot'], [2, ''], [3, '']],
      },
    })
  })

  it('holds an unfinished, unnamed grid', () => {
    const file = JSON.parse(writeIpuz({ title: ' ', author: '', clues: {}, grid: { width: 2, height: 1, cells: ['A', ''] } }, 2026))
    expect(file.solution).toEqual([['A', 0]])
    expect(file).not.toHaveProperty('title')
    expect(file).not.toHaveProperty('copyright')
  })
})

describe('exporting', () => {
  it('names the file after the title and mentions missing clues', () => {
    expect(exportPuzzle(PUZZLE, 'puz')).toMatchObject({ ok: true, name: 'Q-A-Test.puz', notes: ['2 clues missing.'] })
    expect(exportPuzzle({ ...PUZZLE, title: '../..' }, 'ipuz')).toMatchObject({ name: 'puzzle-3x4.ipuz' })
  })

  it('takes an unfinished grid only as .ipuz', () => {
    const puzzle = { ...PUZZLE, grid: { ...PUZZLE.grid, cells: PUZZLE.grid.cells.with(0, '') } }
    expect(exportPuzzle(puzzle, 'puz')).toEqual({ ok: false, reason: expect.stringContaining('1 square is empty') })
    expect(exportPuzzle(puzzle, 'ipuz')).toMatchObject({ ok: true, notes: ['1 square still empty.', '4 clues missing.'] })
  })

  it('has nothing to do for a grid of blocks', () => {
    expect(exportPuzzle({ ...PUZZLE, grid: { width: 1, height: 1, cells: ['#'] } }, 'ipuz').ok).toBe(false)
  })
})
