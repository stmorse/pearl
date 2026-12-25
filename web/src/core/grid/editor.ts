import { createStore, type Store } from '../store.ts'
import { change, type Editing, startEditing } from './editing.ts'
import type { Puzzle } from '../files/puzzle.ts'
import { emptyGrid, isSymmetric } from './grid.ts'
import { type Clues, Library, type PuzzleSummary, type SavedPuzzle } from './library.ts'

export interface EditorState extends Editing {
  id: string
  title: string
  author: string
  clues: Clues
  /** `new` until the first change: an untouched grid is not worth keeping. */
  saving: 'new' | 'saved' | 'failed'
  puzzles: PuzzleSummary[]
}

/** The open puzzle, and moving between puzzles. Every change is saved at once. */
export interface Editor {
  state: Store<EditorState>
  apply(edit: (state: Editing) => Editing): void
  rename(title: string): void
  setAuthor(author: string): void
  /** Write an answer's clue. An empty one is forgotten. */
  setClue(answer: string, clue: string): void
  setSymmetric(symmetric: boolean): void
  create(size: number): void
  /** Open a puzzle from elsewhere as a new one of yours. */
  add(puzzle: Puzzle): void
  open(id: string): void
  /** Delete the open puzzle for good and go to the latest of the others. */
  remove(): void
  /** Another tab changed something in storage. */
  changedElsewhere(key: string | null): void
}

interface Options {
  now?: () => Date
  newId?: () => string
}

export function createEditor(library: Library, options: Options = {}): Editor {
  const { now = () => new Date(), newId = () => crypto.randomUUID() } = options
  const state = createStore<EditorState>(latest())

  function blank(size: number, author = ''): EditorState {
    const grid = startEditing(emptyGrid(size))
    return { ...grid, id: newId(), title: '', author, clues: {}, saving: 'new', puzzles: library.list() }
  }

  function opened({ id, title, author, grid, symmetric, clues }: SavedPuzzle): EditorState {
    return { ...startEditing(grid, symmetric), id, title, author, clues, saving: 'saved', puzzles: library.list() }
  }

  /** What to show first: the puzzle last worked on, or a new one. */
  function latest(): EditorState {
    const last = library.last
    const found = (last && library.load(last)) || library.list().map(({ id }) => library.load(id))[0]
    return found ? opened(found) : blank(15)
  }

  function save(next: EditorState): void {
    const { id, title, author, symmetric, grid, clues } = next
    try {
      library.save({ id, title, author, symmetric, grid, clues, updated: now().toISOString() })
      library.last = id
      state.set({ ...next, saving: 'saved', puzzles: library.list() })
    } catch {
      state.set({ ...next, saving: 'failed' })
    }
  }

  return {
    state,

    apply(edit) {
      const before = state.get()
      const edited = edit(before)
      if (edited === before) return
      const next = { ...before, ...edited }
      if (next.grid === before.grid) state.set(next)
      else save(next)
    },

    rename: (title) => save({ ...state.get(), title }),

    setAuthor: (author) => save({ ...state.get(), author }),

    setClue(answer, clue) {
      const { [answer]: _, ...others } = state.get().clues
      save({ ...state.get(), clues: clue === '' ? others : { ...others, [answer]: clue } })
    },

    setSymmetric(symmetric) {
      const next = { ...state.get(), symmetric }
      if (next.saving === 'new') state.set(next)
      else save(next)
    },

    // Most people's puzzles are all by the same person.
    create: (size) => state.set(blank(size, state.get().author)),

    add({ title, author, grid, clues }) {
      const editing = startEditing(grid, isSymmetric(grid))
      save({ ...editing, id: newId(), title, author, clues, saving: 'new', puzzles: [] })
    },

    open(id) {
      const puzzle = library.load(id)
      if (!puzzle) return state.set({ ...state.get(), puzzles: library.list() })
      state.set(opened(puzzle))
      try {
        library.last = id
      } catch {
        // Only means a reload may start on a different puzzle.
      }
    },

    remove() {
      library.remove(state.get().id)
      state.set(latest())
    },

    changedElsewhere(key) {
      const id = Library.idFrom(key)
      if (key !== null && !id) return
      const before = state.get()
      const puzzles = library.list()
      const puzzle = id === before.id ? library.load(id) : null
      if (!puzzle) return state.set({ ...before, puzzles })
      const { title, author, symmetric, grid, clues } = puzzle
      // One undo step, so nothing here is lost if the other tab was a mistake.
      const same = grid.cells.join() === before.grid.cells.join()
      state.set({ ...before, ...(same ? {} : change(before, grid)), title, author, symmetric, clues, saving: 'saved', puzzles })
    },
  }
}
