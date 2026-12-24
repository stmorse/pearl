import type { MethodMap, Notice, Request, Response } from './protocol.ts'

/** The part of a Web Worker the client uses. Lets tests substitute a fake. */
export interface WorkerLike {
  postMessage(message: unknown): void
  addEventListener(type: 'message', listener: (event: { data: never }) => void): void
  addEventListener(type: 'error', listener: (event: { message?: string }) => void): void
  terminate(): void
}

type Pending = {
  resolve: (value: unknown) => void
  reject: (reason: Error) => void
}

/**
 * The page's end of a worker.
 *
 * Each call is sent as a message and resolves when the matching reply comes
 * back, so callers just `await client.call('version', undefined)`.
 */
export class WorkerClient<M extends MethodMap<M>, E = never> {
  private readonly worker: WorkerLike
  private readonly pending = new Map<number, Pending>()
  private nextId = 1
  private failure: Error | null = null

  /** `name` appears in error messages: "the engine worker crashed". */
  constructor(worker: WorkerLike, name: string, onNotice?: (event: E) => void) {
    this.worker = worker
    this.name = name
    worker.addEventListener('message', (event: { data: Response | Notice<E> }) => {
      if ('event' in event.data) onNotice?.(event.data.event)
      else this.settle(event.data)
    })
    worker.addEventListener('error', (event) => {
      this.fail(new Error(event.message || `the ${name} worker crashed`))
    })
  }

  private readonly name: string

  call<K extends keyof M>(method: K, params: M[K]['params']): Promise<M[K]['result']> {
    if (this.failure) return Promise.reject(this.failure)
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as Pending['resolve'], reject })
      this.worker.postMessage({ id, method, params } as Request<M>)
    })
  }

  /** Stop the worker. Calls still in flight are rejected. */
  dispose(): void {
    this.worker.terminate()
    this.fail(new Error(`the ${this.name} was shut down`))
  }

  private settle(response: Response): void {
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
