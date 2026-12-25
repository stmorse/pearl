import { layoutOf } from '../grid/grid.ts'
import { plural } from '../plural.ts'
import { checkSize, clueBook, FileProblem, type ReadFile, Squares } from './read.ts'

const MAGIC = 'ACROSS&DOWN\0'
const HEADER = 0x34

/** Whether there is a .puz header anywhere: some files have something in front. */
export const isPuz = (file: Uint8Array) => indexOf(file, MAGIC) >= 2

/** Read a .puz file. For the format, see puz.ts. */
export function readPuz(file: Uint8Array): ReadFile {
  const bytes = file.subarray(indexOf(file, MAGIC) - 2)
  if (bytes.length < HEADER) throw damaged()
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)

  const width = bytes[0x2c]
  const height = bytes[0x2d]
  checkSize(width, height)
  if (view.getUint16(0x32, true) & 4) {
    throw new FileProblem('This puzzle’s solution is locked. Unlock it in the app it came from, then save it again.')
  }

  // Older files say Latin-1, but Windows programs put curly quotes in them.
  const text = new TextDecoder(bytes[0x18] === '2'.charCodeAt(0) ? 'utf-8' : 'windows-1252')
  const area = width * height
  let at = HEADER + area * 2 // The solution, then a solver's progress, not needed here.
  if (bytes.length < at) throw damaged()

  const squares = new Squares()
  for (const byte of bytes.subarray(HEADER, HEADER + area)) {
    const cell = String.fromCharCode(byte)
    if (cell === '.' || cell === ':') squares.block()
    else squares.open(cell === '-' || cell === ' ' ? '' : cell)
  }
  const grid = squares.grid(width, height)

  const string = () => {
    const end = bytes.indexOf(0, at)
    if (end < 0) throw damaged()
    const value = text.decode(bytes.subarray(at, end)).trim()
    at = end + 1
    return value
  }
  const [title, author] = [string(), string()]
  string() // Copyright. An export writes its own.
  const texts = Array.from({ length: view.getUint16(0x2e, true) }, string)
  const notepad = at < bytes.length ? string() : ''
  const { rebus, circles } = extras(bytes, at)

  const slots = [...layoutOf(grid).slots].sort(
    (a, b) => a.number - b.number || (a.direction === 'across' ? -1 : 1),
  )
  const notes = squares.notes()
  if (rebus > 0) notes.push(`${plural(rebus, 'rebus square')} kept only the first letter.`)
  if (circles) notes.push('Circles left out.')
  if (notepad !== '') notes.push('The notepad was left out.')

  // The clues have no numbers: the order is all there is to go by.
  if (texts.length !== slots.length) {
    if (texts.some((clue) => clue !== '')) notes.push('The clues were left out: there are not as many as there are entries.')
    return { puzzle: { title, author, grid, clues: {} }, notes }
  }
  const book = clueBook(
    grid,
    slots.map((slot, i) => ({ start: slot.cells[0], direction: slot.direction, text: texts[i] })),
  )
  return { puzzle: { title, author, grid, clues: book.clues }, notes: [...notes, ...book.notes] }
}

const damaged = () => new FileProblem('This .puz file is damaged: it ends too soon.')

/** Optional sections after the text, each a name, a length, a checksum and its data. */
function extras(bytes: Uint8Array, from: number): { rebus: number; circles: boolean } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let rebus = 0
  let circles = false
  for (let at = from; at + 8 <= bytes.length; ) {
    const name = String.fromCharCode(...bytes.subarray(at, at + 4))
    const length = view.getUint16(at + 4, true)
    const data = bytes.subarray(at + 8, at + 8 + length)
    if (name === 'GRBS') rebus = data.filter((byte) => byte > 0).length
    if (name === 'GEXT') circles = data.some((byte) => byte & 0x80)
    at += 8 + length + 1
  }
  return { rebus, circles }
}

function indexOf(bytes: Uint8Array, text: string): number {
  const wanted = Array.from(text, (letter) => letter.charCodeAt(0))
  for (let at = bytes.indexOf(wanted[0]); at >= 0; at = bytes.indexOf(wanted[0], at + 1)) {
    if (wanted.every((byte, i) => bytes[at + i] === byte)) return at
  }
  return -1
}
