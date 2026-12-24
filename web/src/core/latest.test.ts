import { describe, expect, it } from 'vitest'
import { Latest } from './latest.ts'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}

describe('Latest', () => {
  it('returns the result when nothing overtakes it', async () => {
    await expect(new Latest().run(async () => 5)).resolves.toBe(5)
  })

  it('runs only the first and the newest of a burst, and reports only the newest', async () => {
    const latest = new Latest()
    const started: string[] = []
    const gate = deferred<string>()
    const first = latest.run(() => (started.push('a'), gate.promise))
    const second = latest.run(async () => (started.push('b'), 'b'))
    const third = latest.run(async () => (started.push('c'), 'c'))
    gate.resolve('a')
    expect(await Promise.all([first, second, third])).toEqual([undefined, undefined, 'c'])
    expect(started).toEqual(['a', 'c'])
  })

  it('reports an error only if it is still wanted', async () => {
    const latest = new Latest()
    await expect(latest.run(() => Promise.reject(new Error('no')))).rejects.toThrow('no')
    const gate = deferred<string>()
    const stale = latest.run(() => gate.promise)
    const fresh = latest.run(async () => 'ok')
    gate.reject(new Error('too late'))
    expect(await stale).toBeUndefined()
    expect(await fresh).toBe('ok')
  })

  it('drops running and waiting work on cancel', async () => {
    const latest = new Latest()
    const gate = deferred<string>()
    const running = latest.run(() => gate.promise)
    const waiting = latest.run(async () => 'never')
    latest.cancel()
    gate.resolve('x')
    expect(await Promise.all([running, waiting])).toEqual([undefined, undefined])
    expect(await latest.run(async () => 'next')).toBe('next')
  })
})
