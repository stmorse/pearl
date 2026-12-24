import type { Impl, MethodMap, Request, Response } from './protocol.ts'

/**
 * Run one request against a worker's functions and build the reply.
 *
 * Kept separate from the workers so it can be tested without a browser.
 * `impl` may be a promise, for workers that load something first; a load
 * failure becomes an error reply rather than a silent hang.
 */
export async function dispatch<M extends MethodMap<M>>(
  request: Request<M>,
  impl: Impl<M> | Promise<Impl<M>>,
): Promise<Response> {
  try {
    const handler = (await impl)[request.method] as ((params: unknown) => unknown) | undefined
    if (typeof handler !== 'function') {
      throw new Error(`unknown method: ${String(request.method)}`)
    }
    return { id: request.id, ok: true, result: await handler(request.params) }
  } catch (error) {
    return { id: request.id, ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}
