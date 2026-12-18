import type { EngineMethod, EngineMethods, EngineRequest, EngineResponse } from './protocol.ts'

/** The part of a Web Worker the client uses. Lets tests substitute a fake. */
export interface WorkerLike {
  postMessage(message: EngineRequest): void
  addEventListener(type: 'message', listener: (event: { data: EngineResponse }) => void): void
  addEventListener(type: 'error', listener: (event: { message?: string }) => void): void
  terminate(): void
}

type Pending = {
  resolve: (value: unknown) => void
  reject: (reason: Error) => void
}

/**
 * The page's handle on the fill engine.
 *
 * Each call is sent to the worker as a message and resolves when the matching
 * reply comes back, so callers just `await engine.version()`.
 */
export class EngineClient {
  private readonly worker: WorkerLike
  private readonly pending = new Map<number, Pending>()
  private nextId = 1
  private failure: Error | null = null

  constructor(worker: WorkerLike = spawnWorker()) {
    this.worker = worker
    worker.addEventListener('message', (event) => this.settle(event.data))
    worker.addEventListener('error', (event) => {
      this.fail(new Error(event.message || 'the engine worker crashed'))
    })
  }

  version(): Promise<string> {
    return this.call('version', undefined)
  }

  /** Stop the worker. Calls still in flight are rejected. */
  dispose(): void {
    this.worker.terminate()
    this.fail(new Error('the engine was shut down'))
  }

  private call<M extends EngineMethod>(
    method: M,
    params: EngineMethods[M]['params'],
  ): Promise<EngineMethods[M]['result']> {
    if (this.failure) return Promise.reject(this.failure)
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as Pending['resolve'], reject })
      this.worker.postMessage({ id, method, params } as EngineRequest)
    })
  }

  private settle(response: EngineResponse): void {
    const waiting = this.pending.get(response.id)
    if (!waiting) return
    this.pending.delete(response.id)
    if (response.ok) waiting.resolve(response.result)
    else waiting.reject(new Error(response.error))
  }

  private fail(error: Error): void {
    this.failure = error
    for (const waiting of this.pending.values()) waiting.reject(error)
    this.pending.clear()
  }
}

function spawnWorker(): WorkerLike {
  return new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }) as WorkerLike
}
