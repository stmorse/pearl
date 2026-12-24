/** How often an answer has appeared in the puzzle archive. */
export interface Usage {
  uses: number
  /** Uses since 1993-11-21, the start of the Shortz era. */
  modernUses: number
  /** YYYY-MM-DD */
  firstDate: string
  lastDate: string
  /** Seven counts, Monday first. */
  weekdays: number[]
}

export interface WordRow {
  word: string
  /** One per wordlist, in the order the lists were loaded. Null: not in that list. */
  scores: (number | null)[]
  /** Null: never seen in the archive. */
  usage: Usage | null
}

/** `score:0` sorts by the first list's score, `score:1` by the second's. */
export type SortKey = 'word' | 'length' | 'uses' | 'lastDate' | `score:${number}`

export interface WordQuery {
  pattern: string
  minLength: number | null
  maxLength: number | null
  /** Keep words that at least one list scores this high. Null keeps unscored words too. */
  minScore: number | null
  sort: SortKey
  descending: boolean
  limit: number
}

export type WordResult =
  | { state: 'empty' }
  | { state: 'invalid'; error: string }
  | { state: 'found'; total: number; rows: WordRow[] }

export interface WordIndexInfo {
  words: number
  /** Words that come only from the archive, in no list. */
  unlisted: number
  hasUsage: boolean
}
