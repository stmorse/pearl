import { describe, expect, it } from 'vitest'
import type { WorkerLike } from '../worker/client.ts'
import { dispatch } from '../worker/dispatch.ts'
import type { Response } from '../worker/protocol.ts'
import { EngineClient } from './client.ts'
import type { EngineImpl, EngineRequest } from './protocol.ts'
import { engineWordlist, gridText, readAnalysis, readFill } from './wire.ts'

const fakeEngine: EngineImpl = {
  load: () => 99,
  analyze: () => ({ slots: [], letters: [] }),
  fill: () => ({ state: 'impossible' }),
}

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
    const response = await dispatch({ id: 7, method: 'load', params: { list: 'x' } }, Promise.resolve(fakeEngine))
    expect(response).toEqual({ id: 7, ok: true, result: 99 })
  })

  it('reports an unknown method as an error', async () => {
    const request = { id: 1, method: 'nope', params: undefined } as unknown as EngineRequest
    const response = await dispatch(request, Promise.resolve(fakeEngine))
    expect(response).toEqual({ id: 1, ok: false, error: 'unknown method: nope' })
  })

  it('reports a failed engine load as an error', async () => {
    const broken = Promise.reject<EngineImpl>(new Error('wasm failed to load'))
    const response = await dispatch({ id: 2, method: 'load', params: { list: 'x' } }, broken)
    expect(response).toEqual({ id: 2, ok: false, error: 'wasm failed to load' })
  })
})

describe('EngineClient', () => {
  it('resolves a call with the worker reply', async () => {
    const client = new EngineClient(new FakeWorker(Promise.resolve(fakeEngine)))
    await expect(client.load('x')).resolves.toBe(99)
  })

  it('matches replies to calls by id, even out of order', async () => {
    const worker = new FakeWorker(null)
    const client = new EngineClient(worker)
    const first = client.load('x')
    const second = client.load('x')
    const [a, b] = worker.sent

    worker.reply({ id: b.id, ok: true, result: 2 })
    worker.reply({ id: a.id, ok: true, result: 1 })

    await expect(first).resolves.toBe(1)
    await expect(second).resolves.toBe(2)
  })

  it('rejects when the engine reports an error', async () => {
    const broken = Promise.reject<EngineImpl>(new Error('wasm failed to load'))
    const client = new EngineClient(new FakeWorker(broken))
    await expect(client.load('x')).rejects.toThrow('wasm failed to load')
  })

  it('rejects calls in flight, and later calls, if the worker crashes', async () => {
    const worker = new FakeWorker(null)
    const client = new EngineClient(worker)
    const inFlight = client.load('x')

    worker.crash('out of memory')

    await expect(inFlight).rejects.toThrow('out of memory')
    await expect(client.load('x')).rejects.toThrow('out of memory')
  })

  it('terminates the worker and rejects calls in flight on dispose', async () => {
    const worker = new FakeWorker(null)
    const client = new EngineClient(worker)
    const inFlight = client.load('x')

    client.dispose()

    expect(worker.terminated).toBe(true)
    await expect(inFlight).rejects.toThrow('shut down')
  })
})

describe('wire format', () => {
  it('gives the engine lowercase words it can place', () => {
    expect(engineWordlist(`Tea Time;50\r\nR2D2;60\nTEATIME;40\n${'A'.repeat(22)};50`)).toBe('teatime;50')
  })

  it('writes a grid as text', () => {
    expect(gridText({ width: 2, height: 2, cells: ['A', '', '#', 'B'] })).toBe('a.#b')
  })

  it('reads an analysis', () => {
    const json = '{"letters":[2,26],"slots":[{"count":2,"dead":false,"score":null,"best":[["cat",70,3],["cut",50,null]]}]}'
    expect(readAnalysis(json).slots[0].best).toEqual([
      { word: 'CAT', score: 70, leaves: 3 },
      { word: 'CUT', score: 50, leaves: null },
    ])
  })

  it('reads how a fill went', () => {
    expect(readFill('filled ca#')).toEqual({ state: 'filled', cells: 'CA#', rest: 'fillable' })
    expect(readFill('rest-stuck ca#')).toMatchObject({ rest: 'stuck' })
    expect(readFill('rest-unknown ca#')).toMatchObject({ rest: 'unknown' })
    expect(readFill('out-of-time')).toEqual({ state: 'out-of-time' })
  })
})
