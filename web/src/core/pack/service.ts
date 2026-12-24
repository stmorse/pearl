import { type Manifest, siteManifest } from '../data/manifest.ts'
import { createStore } from '../store.ts'
import { WorkerClient, type WorkerLike } from '../worker/client.ts'
import type { PackMethods, PackNotice } from './protocol.ts'
import type { AnswerHistory, ClueQuery, ClueResult, PackStatus } from './types.ts'

/** The puzzle pack for the rest of the app. Opens on first use, if this site has one. */
export class PackService {
  readonly status = createStore<PackStatus>({ state: 'idle' })
  private client: WorkerClient<PackMethods, PackNotice> | null = null
  private readonly spawn: () => WorkerLike
  private readonly manifest: () => Promise<Manifest>

  constructor(spawn: () => WorkerLike, manifest: () => Promise<Manifest>) {
    this.spawn = spawn
    this.manifest = manifest
  }

  /** Open the pack the first time it is needed. A pack in use elsewhere is left there. */
  start(): void {
    if (this.status.get().state === 'idle') void this.connect()
  }

  /** Open the pack, taking it over from another tab if necessary. */
  async connect(): Promise<void> {
    this.status.set({ state: 'connecting', loaded: null })
    try {
      const { pack } = await this.manifest()
      if (!pack) {
        this.status.set({ state: 'absent' })
        return
      }
      this.client ??= new WorkerClient<PackMethods, PackNotice>(this.spawn(), 'puzzle pack', (status) =>
        this.status.set(status),
      )
      await this.client.call('connect', pack)
    } catch (error) {
      this.client?.dispose()
      this.client = null
      this.status.set({ state: 'failed', reason: error instanceof Error ? error.message : String(error) })
    }
  }

  searchClues(query: ClueQuery): Promise<ClueResult> {
    return this.ask((client) => client.call('searchClues', query))
  }

  history(answer: string): Promise<AnswerHistory | null> {
    return this.ask((client) => client.call('history', answer))
  }

  private ask<T>(request: (client: WorkerClient<PackMethods, PackNotice>) => Promise<T>): Promise<T> {
    return this.client ? request(this.client) : Promise.reject(new Error('no puzzle pack is connected'))
  }
}

export const pack = new PackService(
  () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }) as WorkerLike,
  siteManifest,
)
