import { createStore, type Store } from '../store.ts'
import { change, type Editing, startEditing } from './editing.ts'
import { emptyGrid } from './grid.ts'
import { Library, type PuzzleSummary, type SavedPuzzle } from './library.ts'

export interface EditorState extends Editing {
  id: string
  title: string
  /** `new` until the first change: an untouched grid is not worth keeping. */
  saving: 'new' | 'saved' | 'failed'
  puzzles: PuzzleSummary[]
}

/** The open puzzle, and moving between puzzles. Every change is saved at once. */
export interface Editor {
  state: Store<EditorState>
  apply(edit: (state: Editing) => Editing): void
  rename(title: string): void
  setSymmetric(symmetric: boolean): void
  create(size: number): void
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

  function blank(size: number): EditorState {
    return { ...startEditing(emptyGrid(size)), id: newId(), title: '', saving: 'new', puzzles: library.list() }
  }

  function opened({ id, title, grid, symmetric }: SavedPuzzle): EditorState {
    return { ...startEditing(grid, symmetric), id, title, saving: 'saved', puzzles: library.list() }
  }

  /** What to show first: the puzzle last worked on, or a new one. */
  function latest(): EditorState {
    const last = library.last
    const found = (last && library.load(last)) || library.list().map(({ id }) => library.load(id))[0]
    return found ? opened(found) : blank(15)
  }

  function save(next: EditorState): void {
    const { id, title, symmetric, grid } = next
    try {
      library.save({ id, title, symmetric, grid, updated: now().toISOString() })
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

    setSymmetric(symmetric) {
      const next = { ...state.get(), symmetric }
      if (next.saving === 'new') state.set(next)
      else save(next)
    },

    create: (size) => state.set(blank(size)),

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
      const { title, symmetric, grid } = puzzle
      // One undo step, so nothing here is lost if the other tab was a mistake.
      const same = grid.cells.join() === before.grid.cells.join()
      state.set({ ...before, ...(same ? {} : change(before, grid)), title, symmetric, saving: 'saved', puzzles })
    },
  }
}
