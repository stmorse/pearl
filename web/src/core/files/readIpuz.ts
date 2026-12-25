import { type Direction, layoutOf } from '../grid/grid.ts'
import { checkSize, clueBook, FileProblem, type PlacedClue, type ReadFile, Squares } from './read.ts'

type Json = Record<string, unknown>

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)
const textOf = (value: unknown) => (typeof value === 'string' || typeof value === 'number' ? String(value) : '')

/** Read an .ipuz crossword. For the format, see ipuz.ts. */
export function readIpuz(source: string): ReadFile {
  const file = parse(source)
  const kinds = [file.kind].flat().map(textOf)
  if (!kinds.some((kind) => kind.startsWith('http://ipuz.org/crossword') || kind.startsWith('https://ipuz.org/crossword'))) {
    throw new FileProblem('This .ipuz file is not a crossword.')
  }

  const { dimensions } = file
  const width = Number(isObject(dimensions) && dimensions.width)
  const height = Number(isObject(dimensions) && dimensions.height)
  checkSize(width, height)
  const puzzle = rows(file.puzzle, width, height)
  if (!puzzle) throw new FileProblem('This .ipuz file is damaged: its grid does not match its size.')
  const solution = rows(file.solution, width, height)

  const block = textOf(file.block ?? '#')
  const empty = textOf(file.empty ?? 0)
  const squares = new Squares()
  /** Where each label is printed. */
  const labels = new Map<string, number>()
  let missing = false
  let marked = false
  puzzle.forEach((cell, index) => {
    const label = isObject(cell) ? cell.cell : cell
    const style = isObject(cell) ? styleOf(cell.style, file.styles) : null
    if (style?.barred) throw new FileProblem('This puzzle uses bars instead of blocks, which pearl cannot show.')
    if (style && (style.shapebg || style.color || style.highlight)) marked = true
    // A square that is not part of the puzzle at all.
    if (label === null || label === undefined) {
      if (cell === null) missing = true
      if (!isObject(cell) || cell.value === undefined) return squares.block()
    }
    if (textOf(label) === block) return squares.block()
    if (textOf(label) !== empty && textOf(label) !== '') labels.set(textOf(label), index)

    let answer = solution?.[index] ?? (isObject(cell) ? cell.value : '')
    if (isObject(answer)) answer = answer.value
    const letters = textOf(answer)
    squares.open(letters === empty || letters === block ? '' : letters)
  })
  const grid = squares.grid(width, height)

  const notes = squares.notes()
  if (!solution) notes.push('The file has no solution, so the squares are empty.')
  if (missing) notes.push('Squares missing from the grid became blocks.')
  if (marked) notes.push('Circles and shading left out.')
  if (textOf(file.notes) !== '' || textOf(file.intro) !== '') notes.push('The notes were left out.')

  const { numbers } = layoutOf(grid)
  // Go by the numbers printed in the file. Failing that, by the usual ones.
  const startOf = (label: string) => labels.get(label) ?? numbers.indexOf(Number(label) || -1)
  const book = clueBook(grid, cluesOf(file.clues, startOf))
  return {
    puzzle: { title: plain(textOf(file.title)), author: plain(textOf(file.author)), grid, clues: book.clues },
    notes: [...notes, ...book.notes],
  }
}

function parse(source: string): Json {
  // The first version of the format wrapped the data in a call: ipuz({...})
  const text = source.replace(/^\uFEFF/, '').trim().replace(/^ipuz\s*\(([\s\S]*)\)\s*;?$/, '$1')
  try {
    const file: unknown = JSON.parse(text)
    if (isObject(file)) return file
  } catch {
    // Said below.
  }
  throw new FileProblem('This is not an .ipuz file, or it is damaged.')
}

function rows(value: unknown, width: number, height: number): unknown[] | null {
  if (!Array.isArray(value) || value.length !== height) return null
  return value.every((row) => Array.isArray(row) && row.length === width) ? value.flat() : null
}

/** A square's style: written out, or the name of one in the file's list. */
function styleOf(style: unknown, named: unknown): Json | null {
  if (typeof style === 'string' && isObject(named)) style = named[style]
  return isObject(style) ? style : null
}

function cluesOf(lists: unknown, startOf: (label: string) => number): PlacedClue[] {
  if (!isObject(lists)) return []
  return Object.entries(lists).flatMap(([heading, list]) => {
    // A heading may carry its own wording: `Across:Horizontal`.
    const direction = heading.split(':')[0].toLowerCase()
    if ((direction !== 'across' && direction !== 'down') || !Array.isArray(list)) return []
    return list.flatMap((item): PlacedClue[] => {
      const [label, clue] = Array.isArray(item) ? item : isObject(item) ? [item.number ?? item.label, item.clue] : []
      if (label === undefined) return []
      return [{ start: startOf(textOf(label)), direction: direction as Direction, text: plain(textOf(clue)) }]
    })
  })
}

const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', hellip: '…',
  eacute: 'é', egrave: 'è', agrave: 'à', ccedil: 'ç', ntilde: 'ñ', ouml: 'ö', uuml: 'ü', auml: 'ä',
  deg: '°', frac12: '½', copy: '©', times: '×',
} // prettier-ignore

/** Text in this format is HTML. pearl's is plain, so formatting goes. */
function plain(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/?[a-z][^<>]*>/gi, '')
    .replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(\w+));/gi, (whole, decimal, hex, name) => {
      if (name) return NAMED[name] ?? whole
      const code = decimal ? Number(decimal) : Number.parseInt(hex, 16)
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole
    })
    .replace(/\s+/g, ' ')
    .trim()
}
