import type { EngineImpl, EngineRequest, EngineResponse } from './protocol.ts'

/**
 * Run one request against the engine and build the reply.
 *
 * Kept separate from the worker so it can be tested without WASM or a browser.
 * `engine` is a promise because the WASM module loads asynchronously; a load
 * failure becomes an error reply rather than a silent hang.
 */
export async function dispatch(
  request: EngineRequest,
  engine: Promise<EngineImpl>,
): Promise<EngineResponse> {
  try {
    const impl = await engine
    const handler = impl[request.method] as ((params: unknown) => unknown) | undefined
    if (typeof handler !== 'function') {
      throw new Error(`unknown engine method: ${String(request.method)}`)
    }
    return { id: request.id, ok: true, result: handler(request.params) }
  } catch (error) {
    return { id: request.id, ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}
