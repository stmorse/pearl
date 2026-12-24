import { WorkerClient, type WorkerLike } from '../worker/client.ts'
import type { EngineMethods } from './protocol.ts'

/** The page's handle on the fill engine. */
export class EngineClient {
  private readonly rpc: WorkerClient<EngineMethods>

  constructor(worker: WorkerLike = spawnWorker()) {
    this.rpc = new WorkerClient(worker, 'engine')
  }

  version(): Promise<string> {
    return this.rpc.call('version', undefined)
  }

  /** Stop the worker. Calls still in flight are rejected. */
  dispose(): void {
    this.rpc.dispose()
  }
}

function spawnWorker(): WorkerLike {
  return new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }) as WorkerLike
}
