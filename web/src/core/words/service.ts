import { type Manifest, siteManifest, type WordlistSource } from '../data/manifest.ts'
import { createStore } from '../store.ts'
import { WorkerClient, type WorkerLike } from '../worker/client.ts'
import type { WordMethods } from './protocol.ts'
import type { WordIndexInfo, WordQuery, WordResult, WordRow } from './types.ts'

export type WordStatus =
  | { state: 'idle' }
  | { state: 'loading' }
  | { state: 'ready'; lists: WordlistSource[]; info: WordIndexInfo }
  | { state: 'failed'; reason: string }

/**
 * Word search for the rest of the app. Loads on first use.
 *
 * Some regular expressions take practically forever (`/(A+)+B/` and the like).
 * Nothing can interrupt one, so a search that overruns gets its worker
 * stopped, and a new worker loads the lists again.
 */
export class WordService {
  readonly status = createStore<WordStatus>({ state: 'idle' })
  private client: Promise<WorkerClient<WordMethods>> | null = null
  private readonly spawn: () => WorkerLike
  private readonly manifest: () => Promise<Manifest>
  private readonly timeLimit: number

  constructor(spawn: () => WorkerLike, manifest: () => Promise<Manifest>, timeLimit = 4000) {
    this.spawn = spawn
    this.manifest = manifest
    this.timeLimit = timeLimit
  }

  /** Start loading, if that hasn't happened. Progress is reported through `status`. */
  start(): void {
    this.connect().catch(() => {})
  }

  async search(query: WordQuery): Promise<WordResult> {
    const client = await this.connect()
    let timer: ReturnType<typeof setTimeout> | undefined
    const overrun = new Promise<'overrun'>((resolve) => {
      timer = setTimeout(() => resolve('overrun'), this.timeLimit)
    })
    const result = client.call('search', query)
    try {
      const first = await Promise.race([result, overrun])
      if (first !== 'overrun') return first
    } finally {
      clearTimeout(timer)
    }
    result.catch(() => {})
    client.dispose()
    this.client = null
    this.start()
    return { state: 'invalid', error: 'That pattern took too long, so the search was stopped. Try a simpler one.' }
  }

  async lookup(word: string): Promise<WordRow | null> {
    return (await this.connect()).call('lookup', word)
  }

  /** Several words at once, in the same order. */
  async lookupAll(all: string[]): Promise<(WordRow | null)[]> {
    return (await this.connect()).call('lookupAll', all)
  }

  private connect(): Promise<WorkerClient<WordMethods>> {
    this.client ??= this.load().catch((error: Error) => {
      this.client = null
      this.status.set({ state: 'failed', reason: error.message })
      throw error
    })
    return this.client
  }

  private async load(): Promise<WorkerClient<WordMethods>> {
    this.status.set({ state: 'loading' })
    const manifest = await this.manifest()
    const client = new WorkerClient<WordMethods>(this.spawn(), 'word search')
    try {
      const info = await client.call('load', {
        lists: manifest.wordlists.map((list) => list.url),
        stats: manifest.statsUrl,
      })
      this.status.set({ state: 'ready', lists: manifest.wordlists, info })
      return client
    } catch (error) {
      client.dispose()
      throw error
    }
  }
}

export const words = new WordService(
  () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }) as WorkerLike,
  siteManifest,
)
