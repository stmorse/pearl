import type { Grid } from './grid.ts'

/**
 * Clues by answer rather than by number: numbers shift whenever a block moves,
 * and a word that is taken out and put back gets its clue back.
 */
export type Clues = Readonly<Record<string, string>>

/** A puzzle as it is kept in the browser. */
export interface SavedPuzzle {
  id: string
  title: string
  author: string
  symmetric: boolean
  grid: Grid
  clues: Clues
  /** ISO date and time of the last change. */
  updated: string
}

export type PuzzleSummary = Pick<SavedPuzzle, 'id' | 'title' | 'updated'> & { width: number; height: number }

const FORMAT = 1
const PREFIX = 'pearl.puzzle.'
const LAST = 'pearl.last-puzzle'

/** The part of the browser's localStorage used here. */
export type KeyValues = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>

/**
 * Your puzzles, in the browser's local storage: small, and written at once, so
 * nothing is lost if the tab closes straight after an edit.
 */
export class Library {
  private readonly storage: KeyValues

  constructor(storage: KeyValues) {
    this.storage = storage
  }

  /** Every saved puzzle, latest first. */
  list(): PuzzleSummary[] {
    const ids: string[] = []
    for (let i = 0; i < this.storage.length; i++) {
      const id = Library.idFrom(this.storage.key(i))
      if (id) ids.push(id)
    }
    return ids
      .flatMap((id) => this.load(id) ?? [])
      .map(({ id, title, updated, grid }) => ({ id, title, updated, width: grid.width, height: grid.height }))
      .sort((a, b) => b.updated.localeCompare(a.updated) || a.id.localeCompare(b.id))
  }

  load(id: string): SavedPuzzle | null {
    const text = this.storage.getItem(PREFIX + id)
    return text === null ? null : parse(id, text)
  }

  /** Keep a puzzle. Throws if the browser refuses, as when storage is full. */
  save({ id, title, author, symmetric, grid, clues, updated }: SavedPuzzle): void {
    const text = JSON.stringify({ format: FORMAT, title, author, symmetric, updated, ...grid, clues })
    this.storage.setItem(PREFIX + id, text)
  }

  remove(id: string): void {
    this.storage.removeItem(PREFIX + id)
  }

  /** The puzzle to come back to. */
  get last(): string | null {
    return this.storage.getItem(LAST)
  }

  set last(id: string) {
    this.storage.setItem(LAST, id)
  }

  /** Which puzzle a storage key holds, if any. */
  static idFrom(key: string | null): string | null {
    return key?.startsWith(PREFIX) ? key.slice(PREFIX.length) : null
  }
}

/** Read a stored puzzle, or null if it is damaged or from a newer version. */
function parse(id: string, text: string): SavedPuzzle | null {
  try {
    // Puzzles saved before there were clues have no author or clues.
    const { format, title, author = '', symmetric, updated, width, height, cells, clues = {} } = JSON.parse(text)
    const sound =
      format === FORMAT &&
      typeof title === 'string' &&
      typeof author === 'string' &&
      typeof updated === 'string' &&
      Number.isInteger(width) &&
      Number.isInteger(height) &&
      Array.isArray(cells) &&
      cells.length > 0 &&
      cells.length === width * height &&
      cells.every((cell) => typeof cell === 'string') &&
      typeof clues === 'object' &&
      clues !== null &&
      Object.values(clues).every((clue) => typeof clue === 'string')
    if (!sound) return null
    return { id, title, author, symmetric: symmetric !== false, updated, grid: { width, height, cells }, clues }
  } catch {
    return null
  }
}

/** Storage that lasts only as long as the page, for when the browser allows none. */
export function memoryStorage(): KeyValues {
  const items = new Map<string, string>()
  return {
    get length() {
      return items.size
    },
    key: (i) => [...items.keys()][i] ?? null,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
  }
}
