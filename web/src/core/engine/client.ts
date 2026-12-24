import { WorkerClient, type WorkerLike } from '../worker/client.ts'
import type { Analysis, EngineMethods, FillQuestion, FillResult, GridQuestion } from './protocol.ts'

/** The fill engine, as the rest of the app sees it. */
export interface FillEngine {
  load(list: string): Promise<number>
  analyze(question: GridQuestion): Promise<Analysis>
  fill(question: FillQuestion): Promise<FillResult>
  /** Stop at once, even in the middle of a fill. Calls still in flight are rejected. */
  dispose(): void
}

/** The page's handle on an engine running in a worker. */
export class EngineClient implements FillEngine {
  private readonly rpc: WorkerClient<EngineMethods>

  constructor(worker: WorkerLike = spawnWorker()) {
    this.rpc = new WorkerClient(worker, 'fill engine')
  }

  load(list: string): Promise<number> {
    return this.rpc.call('load', { list })
  }

  analyze(question: GridQuestion): Promise<Analysis> {
    return this.rpc.call('analyze', question)
  }

  fill(question: FillQuestion): Promise<FillResult> {
    return this.rpc.call('fill', question)
  }

  dispose(): void {
    this.rpc.dispose()
  }
}

function spawnWorker(): WorkerLike {
  return new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }) as WorkerLike
}
