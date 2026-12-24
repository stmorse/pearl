import { parsePattern } from './pattern.ts'
import type { SortKey, Usage, WordIndexInfo, WordQuery, WordResult, WordRow } from './types.ts'

const MISSING = -1

/**
 * Every known word with its scores and usage, searchable by pattern.
 *
 * A plain scan is fast enough (about 600K words in 1-30 ms), so there is no
 * cleverer structure than grouping by length.
 */
export class WordIndex {
  /** Alphabetical. Everything else is addressed by position in this array. */
  private readonly words: string[]
  private readonly scores: Int16Array[]
  private readonly usage: (Usage | null)[]
  private readonly byLength = new Map<number, number[]>()
  readonly info: WordIndexInfo

  constructor(lists: Map<string, number>[], usage: Map<string, Usage>) {
    const all = new Set<string>()
    for (const list of lists) for (const word of list.keys()) all.add(word)
    const listed = all.size
    for (const word of usage.keys()) all.add(word)

    this.words = [...all].sort()
    this.usage = this.words.map((word) => usage.get(word) ?? null)
    this.scores = lists.map((list) => Int16Array.from(this.words, (word) => list.get(word) ?? MISSING))
    this.words.forEach((word, i) => {
      const group = this.byLength.get(word.length)
      if (group) group.push(i)
      else this.byLength.set(word.length, [i])
    })
    this.info = { words: this.words.length, unlisted: this.words.length - listed, hasUsage: usage.size > 0 }
  }

  search(query: WordQuery): WordResult {
    const pattern = parsePattern(query.pattern)
    if (pattern === null) return { state: 'empty' }
    if (!pattern.ok) return { state: 'invalid', error: pattern.error }

    const shortest = Math.max(pattern.length ?? 0, query.minLength ?? 0)
    const longest = Math.min(pattern.length ?? Infinity, query.maxLength ?? Infinity)
    const { minScore } = query
    const matches: number[] = []
    for (const [length, group] of this.byLength) {
      if (length < shortest || length > longest) continue
      for (const i of group) {
        if (minScore !== null && !this.scores.some((list) => list[i] >= minScore && list[i] !== MISSING)) continue
        if (pattern.regex.test(this.words[i])) matches.push(i)
      }
    }
    this.sort(matches, query.sort, query.descending)
    return { state: 'found', total: matches.length, rows: matches.slice(0, query.limit).map((i) => this.row(i)) }
  }

  /** One word's scores and usage, or null if it is in no list and never used. */
  lookup(word: string): WordRow | null {
    let low = 0
    let high = this.words.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (this.words[middle] < word) low = middle + 1
      else high = middle
    }
    return this.words[low] === word ? this.row(low) : null
  }

  private row(i: number): WordRow {
    return {
      word: this.words[i],
      scores: this.scores.map((list) => (list[i] === MISSING ? null : list[i])),
      usage: this.usage[i],
    }
  }

  /** Ties go to the more-used word, then alphabetically. Missing values come last either way. */
  private sort(matches: number[], key: SortKey, descending: boolean): void {
    const uses = (i: number) => this.usage[i]?.uses ?? 0
    const direction = descending ? -1 : 1
    if (key === 'word') {
      matches.sort((a, b) => direction * (a - b))
      return
    }
    const value = this.sortValue(key)
    matches.sort((a, b) => {
      const x = value(a)
      const y = value(b)
      if (x !== y) {
        if (x === null) return 1
        if (y === null) return -1
        return x < y ? -direction : direction
      }
      return uses(b) - uses(a) || a - b
    })
  }

  private sortValue(key: Exclude<SortKey, 'word'>): (i: number) => number | string | null {
    if (key === 'length') return (i) => this.words[i].length
    if (key === 'uses') return (i) => this.usage[i]?.uses ?? null
    if (key === 'lastDate') return (i) => this.usage[i]?.lastDate ?? null
    const list = this.scores[Number(key.slice('score:'.length))]
    if (!list) return () => null
    return (i) => (list[i] === MISSING ? null : list[i])
  }
}
