import type { WordIndexInfo, WordQuery, WordResult, WordRow } from './types.ts'

export interface WordMethods {
  /** Download the lists and build the index. Must finish before anything else is asked. */
  load: { params: { lists: string[]; stats: string | null }; result: WordIndexInfo }
  search: { params: WordQuery; result: WordResult }
  lookup: { params: string; result: WordRow | null }
  lookupAll: { params: string[]; result: (WordRow | null)[] }
}
