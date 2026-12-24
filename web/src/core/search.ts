import { createStore } from './store.ts'
import type { SortKey } from './words/types.ts'

/** Everything the Search page remembers while you visit other sections. */
export interface SearchState {
  mode: 'words' | 'clues'
  /** The answer whose details are open. */
  selected: string | null
  words: {
    pattern: string
    minLength: number | null
    maxLength: number | null
    minScore: number | null
    sort: SortKey
    descending: boolean
    limit: number
  }
  clues: {
    by: 'text' | 'answer'
    text: string
    answer: string
    minLength: number | null
    maxLength: number | null
    limit: number
  }
}

export const FIRST_PAGE = { words: 200, clues: 50 }

export const search = createStore<SearchState>({
  mode: 'words',
  selected: null,
  words: {
    pattern: '',
    minLength: null,
    maxLength: null,
    minScore: null,
    sort: 'score:0',
    descending: true,
    limit: FIRST_PAGE.words,
  },
  clues: { by: 'text', text: '', answer: '', minLength: null, maxLength: null, limit: FIRST_PAGE.clues },
})

/** Change the word search. Anything but asking for more rows starts again from the first page. */
export function editWords(change: Partial<SearchState['words']>): void {
  search.set((state) => ({ ...state, words: { ...state.words, limit: FIRST_PAGE.words, ...change } }))
}

export function editClues(change: Partial<SearchState['clues']>): void {
  search.set((state) => ({ ...state, clues: { ...state.clues, limit: FIRST_PAGE.clues, ...change } }))
}

export function select(answer: string | null): void {
  search.set((state) => ({ ...state, selected: answer }))
}

/** Sort by a column; choosing the current one again reverses it. */
export function sortWords(sort: SortKey): void {
  const { words } = search.get()
  const descending = words.sort === sort ? !words.descending : sort !== 'word' && sort !== 'length'
  editWords({ sort, descending })
}
