import { describe, expect, it } from 'vitest'
import type { WorkerLike } from '../worker/client.ts'
import { dispatch } from '../worker/dispatch.ts'
import type { Response } from '../worker/protocol.ts'
import { EngineClient } from './client.ts'
import type { EngineImpl, EngineRequest } from './protocol.ts'

const fakeEngine: EngineImpl = { version: () => '9.9.9' }

/** A stand-in worker that answers through `dispatch`, or stays silent. */
class FakeWorker implements WorkerLike {
  sent: EngineRequest[] = []
  terminated = false
  private onMessage: ((event: { data: Response }) => void) | null = null
  private onError: ((event: { message?: string }) => void) | null = null
  private readonly engine: Promise<EngineImpl> | null

  constructor(engine: Promise<EngineImpl> | null) {
    this.engine = engine
  }

  postMessage(message: EngineRequest): void {
    this.sent.push(message)
    if (this.engine) void dispatch(message, this.engine).then((data) => this.onMessage?.({ data }))
  }

  addEventListener(type: 'message' | 'error', listener: never): void {
    if (type === 'message') this.onMessage = listener
    else this.onError = listener
  }

  terminate(): void {
    this.terminated = true
  }

  reply(data: Response): void {
    this.onMessage?.({ data })
  }

  crash(message: string): void {
    this.onError?.({ message })
  }
}

describe('dispatch', () => {
  it('returns the result of the requested method', async () => {
    const response = await dispatch({ id: 7, method: 'version', params: undefined }, Promise.resolve(fakeEngine))
    expect(response).toEqual({ id: 7, ok: true, result: '9.9.9' })
  })

  it('reports an unknown method as an error', async () => {
    const request = { id: 1, method: 'nope', params: undefined } as unknown as EngineRequest
    const response = await dispatch(request, Promise.resolve(fakeEngine))
    expect(response).toEqual({ id: 1, ok: false, error: 'unknown method: nope' })
  })

  it('reports a failed engine load as an error', async () => {
    const broken = Promise.reject<EngineImpl>(new Error('wasm failed to load'))
    const response = await dispatch({ id: 2, method: 'version', params: undefined }, broken)
    expect(response).toEqual({ id: 2, ok: false, error: 'wasm failed to load' })
  })
})

describe('EngineClient', () => {
  it('resolves a call with the worker reply', async () => {
    const client = new EngineClient(new FakeWorker(Promise.resolve(fakeEngine)))
    await expect(client.version()).resolves.toBe('9.9.9')
  })

  it('matches replies to calls by id, even out of order', async () => {
    const worker = new FakeWorker(null)
    const client = new EngineClient(worker)
    const first = client.version()
    const second = client.version()
    const [a, b] = worker.sent

    worker.reply({ id: b.id, ok: true, result: 'second' })
    worker.reply({ id: a.id, ok: true, result: 'first' })

    await expect(first).resolves.toBe('first')
    await expect(second).resolves.toBe('second')
  })

  it('rejects when the engine reports an error', async () => {
    const broken = Promise.reject<EngineImpl>(new Error('wasm failed to load'))
    const client = new EngineClient(new FakeWorker(broken))
    await expect(client.version()).rejects.toThrow('wasm failed to load')
  })

  it('rejects calls in flight, and later calls, if the worker crashes', async () => {
    const worker = new FakeWorker(null)
    const client = new EngineClient(worker)
    const inFlight = client.version()

    worker.crash('out of memory')

    await expect(inFlight).rejects.toThrow('out of memory')
    await expect(client.version()).rejects.toThrow('out of memory')
  })

  it('terminates the worker and rejects calls in flight on dispose', async () => {
    const worker = new FakeWorker(null)
    const client = new EngineClient(worker)
    const inFlight = client.version()

    client.dispose()

    expect(worker.terminated).toBe(true)
    await expect(inFlight).rejects.toThrow('shut down')
  })
})
