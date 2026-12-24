import { describe, expect, it } from 'vitest'
import type { WorkerLike } from '../worker/client.ts'
import { dispatch } from '../worker/dispatch.ts'
import type { Impl } from '../worker/protocol.ts'
import { WordIndex } from './index.ts'
import { gridLetters, parseStats, parseWordlist } from './parse.ts'
import { parsePattern } from './pattern.ts'
import type { WordMethods } from './protocol.ts'
import { WordService } from './service.ts'
import type { WordQuery } from './types.ts'

const HEADER = 'answer\tuses\tmodern_uses\tfirst_date\tlast_date\tmon\ttue\twed\tthu\tfri\tsat\tsun\n'

function matches(pattern: string, word: string): boolean {
  const parsed = parsePattern(pattern)
  if (!parsed?.ok) throw new Error(`did not parse: ${pattern}`)
  return parsed.regex.test(word) && (parsed.length === null || parsed.length === word.length)
}

describe('parsePattern', () => {
  it('reads ? as one letter and * as any run', () => {
    expect(matches('a??le', 'APPLE')).toBe(true)
    expect(matches('A..LE', 'APPLE')).toBe(true)
    expect(matches('A??LE', 'ABLE')).toBe(false)
    expect(matches('*BIRD*', 'BIRD')).toBe(true)
    expect(matches('*BIRD*', 'SONGBIRDS')).toBe(true)
    expect(matches('BIRD*', 'SONGBIRD')).toBe(false)
  })

  it('knows when a pattern fixes the length', () => {
    expect(parsePattern('A??LE')).toMatchObject({ length: 5 })
    expect(parsePattern('A*LE')).toMatchObject({ length: null })
  })

  it('ignores spaces and punctuation that never reach the grid', () => {
    expect(matches("rock 'n' roll", 'ROCKNROLL')).toBe(true)
  })

  it('reads slashes as a regular expression, closed or not', () => {
    expect(matches('/^(.)(.).\\2\\1$/', 'LEVEL')).toBe(true)
    expect(matches('/bird', 'SONGBIRDS')).toBe(true)
    expect(matches('/^bird$/', 'BIRDS')).toBe(false)
  })

  it('has nothing to search for in blank input', () => {
    for (const text of ['', '  ', '/', '-']) expect(parsePattern(text)).toBeNull()
  })

  it('explains what is wrong', () => {
    expect(parsePattern('A[BC]')).toMatchObject({ ok: false, error: expect.stringContaining('"["') })
    expect(parsePattern('/(ab/')).toMatchObject({ ok: false, error: expect.stringContaining("isn't complete") })
  })
})

describe('parsing', () => {
  it('reduces entries to grid letters', () => {
    expect(gridLetters('a bright future')).toBe('ABRIGHTFUTURE')
    expect(gridLetters("Rock 'n' roll")).toBe('ROCKNROLL')
    expect(gridLetters('café')).toBe('CAFE')
    expect(gridLetters('7UP')).toBeNull()
    expect(gridLetters('A')).toBeNull()
    expect(gridLetters('--')).toBeNull()
  })

  it('reads either line ending and keeps the best score for a repeated entry', () => {
    expect([...parseWordlist('ice cream;40\r\nICECREAM;50\r\nnoscore\r\ntea;x\r\nTEA;10')]).toEqual([
      ['ICECREAM', 50],
      ['TEA', 10],
    ])
  })

  it('refuses a statistics file with other columns', () => {
    expect(() => parseStats('answer\tuses\nTEA\t1\n')).toThrow('unexpected format')
  })
})

const index = new WordIndex(
  [
    new Map([['APPLE', 50], ['AMPLE', 40], ['ANKLE', 40], ['TEA', 0]]),
    new Map([['APPLE', 20], ['ADDLE', 45]]),
  ],
  parseStats(
    `${HEADER}AMPLE\t3\t1\t1980-01-01\t2001-05-06\t1\t0\t0\t0\t0\t0\t2\nANKLE\t9\t9\t1999-01-01\t2020-05-06\t9\t0\t0\t0\t0\t0\t0\nAISLE\t2\t2\t2000-01-01\t2002-01-01\t0\t2\t0\t0\t0\t0\t0\n`,
  ),
)
const query: WordQuery = {
  pattern: 'A??LE', minLength: null, maxLength: null, minScore: null, sort: 'score:0', descending: true, limit: 50,
}
function found(change: Partial<WordQuery> = {}): string[] {
  const result = index.search({ ...query, ...change })
  if (result.state !== 'found') throw new Error(result.state)
  return result.rows.map((row) => row.word)
}

describe('WordIndex', () => {
  it('combines lists and archive answers without merging their scores', () => {
    expect(index.info).toEqual({ words: 6, unlisted: 1, hasUsage: true })
    expect(index.lookup('APPLE')).toEqual({ word: 'APPLE', scores: [50, 20], usage: null })
    expect(index.lookup('AISLE')).toMatchObject({ scores: [null, null], usage: { uses: 2 } })
    expect(index.lookup('ZEBRA')).toBeNull()
  })

  it('sorts by score, breaks ties by use, and puts missing values last both ways', () => {
    expect(found()).toEqual(['APPLE', 'ANKLE', 'AMPLE', 'AISLE', 'ADDLE'])
    expect(found({ descending: false })).toEqual(['ANKLE', 'AMPLE', 'APPLE', 'AISLE', 'ADDLE'])
    expect(found({ sort: 'lastDate' })).toEqual(['ANKLE', 'AISLE', 'AMPLE', 'ADDLE', 'APPLE'])
    expect(found({ sort: 'word', descending: false })[0]).toBe('ADDLE')
  })

  it('filters by any list score, dropping unscored words, and treats 0 as a score', () => {
    expect(found({ minScore: 45 })).toEqual(['APPLE', 'ADDLE'])
    expect(found({ pattern: '*', minScore: 0 })).toEqual(['APPLE', 'ANKLE', 'AMPLE', 'TEA', 'ADDLE'])
  })

  it('filters by length and counts matches beyond the limit', () => {
    expect(found({ pattern: '*', maxLength: 4 })).toEqual(['TEA'])
    expect(found({ minLength: 6 })).toEqual([])
    expect(index.search({ ...query, limit: 2 })).toMatchObject({ total: 5, rows: { length: 2 } })
  })
})

class FakeWorker implements WorkerLike {
  terminated = false
  private onMessage: ((event: { data: never }) => void) | null = null
  private readonly impl: Impl<WordMethods>
  constructor(impl: Impl<WordMethods>) {
    this.impl = impl
  }
  postMessage(message: unknown): void {
    void dispatch<WordMethods>(message as never, this.impl).then((data) => this.onMessage?.({ data: data as never }))
  }
  addEventListener(type: 'message' | 'error', listener: never): void {
    if (type === 'message') this.onMessage = listener
  }
  terminate(): void {
    this.terminated = true
  }
}

describe('WordService', () => {
  const manifest = async () => ({ wordlists: [], statsUrl: null, pack: null })

  it('stops a search that overruns and recovers with a new worker', async () => {
    const workers: FakeWorker[] = []
    const service = new WordService(
      () => {
        const stuck = workers.length === 0
        const worker = new FakeWorker({
          load: () => index.info,
          search: (q) => (stuck ? new Promise(() => {}) : index.search(q)),
          lookup: (word) => index.lookup(word),
          lookupAll: (all) => all.map((word) => index.lookup(word)),
        })
        workers.push(worker)
        return worker
      },
      manifest,
      20,
    )
    expect(await service.search(query)).toMatchObject({ state: 'invalid', error: expect.stringContaining('too long') })
    expect(workers[0].terminated).toBe(true)
    expect(await service.search(query)).toMatchObject({ state: 'found', total: 5 })
    expect(workers).toHaveLength(2)
    expect(service.status.get().state).toBe('ready')
  })

  it('reports a failed load and tries again on the next search', async () => {
    let broken = true
    const service = new WordService(
      () =>
        new FakeWorker({
          load: () => {
            if (broken) throw new Error('HTTP 500')
            return index.info
          },
          search: (q) => index.search(q),
          lookup: (word) => index.lookup(word),
          lookupAll: (all) => all.map((word) => index.lookup(word)),
        }),
      manifest,
    )
    await expect(service.search(query)).rejects.toThrow('HTTP 500')
    expect(service.status.get()).toEqual({ state: 'failed', reason: 'HTTP 500' })
    broken = false
    expect(await service.search(query)).toMatchObject({ state: 'found' })
  })
})
