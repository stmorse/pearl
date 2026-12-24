// Across Lite's .puz format, the one most solving apps and many editors take.
//
// It has no official description; this follows the community's:
// https://code.google.com/archive/p/puz/wikis/FileFormat.wiki
// Text is Latin-1, so other characters are replaced by the nearest there is.

import { BLOCK } from '../grid/grid.ts'
import { copyright, entries, type Puzzle } from './puzzle.ts'

const HEADER = 0x34
const VERSION = '1.3'

export interface PuzFile {
  bytes: Uint8Array<ArrayBuffer>
  /** Characters the format cannot hold, which became `?`. */
  lost: string[]
}

/** Write a .puz file. Every square must be filled. */
export function writePuz(puzzle: Puzzle, year: number): PuzFile {
  const { width, height, cells } = puzzle.grid
  if (cells.includes('')) throw new Error('a .puz file needs a finished grid')

  const lost = new Set<string>()
  const text = (value: string) => latin1(value, lost)
  // Clues come in number order, across before down where a number has both.
  const inOrder = entries(puzzle).sort((a, b) => a.number - b.number || (a.direction === 'across' ? -1 : 1))
  const solution = text(cells.map((cell) => (cell === BLOCK ? '.' : cell[0])).join(''))
  const progress = text(cells.map((cell) => (cell === BLOCK ? '.' : '-')).join(''))
  const [title, author, rights] = [puzzle.title, puzzle.author, copyright(puzzle, year)].map((s) => text(s.trim()))
  const clues = inOrder.map(({ clue }) => text(clue))

  const strings = [title, author, rights, ...clues, new Uint8Array()] // The last is the notes.
  const size = HEADER + solution.length + progress.length + strings.reduce((sum, s) => sum + s.length + 1, 0)
  const bytes = new Uint8Array(size)
  const view = new DataView(bytes.buffer)

  bytes.set(text('ACROSS&DOWN'), 0x02)
  bytes.set(text(VERSION), 0x18)
  bytes[0x2c] = width
  bytes[0x2d] = height
  view.setUint16(0x2e, clues.length, true)
  view.setUint16(0x30, 1, true) // An ordinary crossword.

  let at = HEADER
  for (const part of [solution, progress]) {
    bytes.set(part, at)
    at += part.length
  }
  for (const part of strings) {
    bytes.set(part, at)
    at += part.length + 1 // Each string ends with a zero, already there.
  }

  const ofText = (start: number) => {
    let sum = start
    // An empty heading is left out; a present one counts its closing zero.
    for (const heading of [title, author, rights]) if (heading.length) sum = checksum([...heading, 0], sum)
    for (const clue of clues) sum = checksum(clue, sum)
    return sum
  }
  const shape = checksum(bytes.subarray(0x2c, 0x34))
  view.setUint16(0x0e, shape, true)
  view.setUint16(0x00, ofText(checksum(progress, checksum(solution, shape))), true)
  const sums = [shape, checksum(solution), checksum(progress), ofText(0)]
  sums.forEach((sum, i) => {
    bytes[0x10 + i] = 'ICHE'.charCodeAt(i) ^ (sum & 0xff)
    bytes[0x14 + i] = 'ATED'.charCodeAt(i) ^ (sum >> 8)
  })

  return { bytes, lost: [...lost] }
}

function checksum(data: Iterable<number>, start = 0): number {
  let sum = start
  for (const byte of data) {
    sum = (sum >> 1) | ((sum & 1) << 15)
    sum = (sum + byte) & 0xffff
  }
  return sum
}

/** Punctuation that word processors like and Latin-1 lacks. */
const PLAIN: Record<string, string> = {
  '‘': "'",
  '’': "'",
  '‚': "'",
  '“': '"',
  '”': '"',
  '„': '"',
  '′': "'",
  '″': '"',
  '–': '-',
  '—': '--',
  '−': '-',
  '…': '...',
  '•': '*',
  '™': '(TM)',
  '€': 'EUR',
  Œ: 'OE',
  œ: 'oe',
  Ł: 'L',
  ł: 'l',
}

function latin1(value: string, lost: Set<string>): Uint8Array {
  const bytes: number[] = []
  const add = (text: string) => {
    for (const letter of text) bytes.push(letter.charCodeAt(0))
  }
  for (const character of value.normalize('NFC')) {
    const code = character.codePointAt(0)!
    if (code < 0x20 || (code >= 0x7f && code < 0xa0)) add(' ') // Control characters; a zero would end the string.
    else if (code <= 0xff) add(character)
    else if (character in PLAIN) add(PLAIN[character])
    else {
      const bare = character.normalize('NFKD').replace(/\p{M}/gu, '')
      if (bare !== '' && /^[\x20-\x7e]+$/.test(bare)) add(bare)
      else {
        lost.add(character)
        add('?')
      }
    }
  }
  return Uint8Array.from(bytes)
}
