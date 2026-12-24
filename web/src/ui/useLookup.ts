import { useEffect, useState } from 'react'
import { Latest } from '../core/latest.ts'

export interface Lookup<T> {
  /** The latest answer. Stays in place while a newer one is on its way. */
  data: T | null
  error: string | null
  busy: boolean
}

/**
 * Ask a worker something, and ask again whenever the question changes.
 *
 * `query` must be plain data; null means there is nothing to ask. `ask` must
 * be a stable function. `delay` waits for a pause in typing.
 */
export function useLookup<Q, T>(query: Q | null, ask: (query: Q) => Promise<T>, delay = 0): Lookup<T> {
  const [latest] = useState(() => new Latest())
  const [answer, setAnswer] = useState<{ key: string; data: T | null; error: string | null } | null>(null)
  const key = query === null ? null : JSON.stringify(query)

  useEffect(() => {
    if (key === null) return
    const timer = setTimeout(() => {
      latest
        .run(async () => ({ data: await ask(JSON.parse(key) as Q) }))
        .then(
          (result) => result && setAnswer({ key, data: result.data, error: null }),
          (error: Error) => setAnswer({ key, data: null, error: error.message }),
        )
    }, delay)
    return () => {
      clearTimeout(timer)
      latest.cancel()
    }
  }, [key, ask, delay, latest])

  if (key === null || answer === null) return { data: null, error: null, busy: key !== null }
  return { data: answer.data, error: answer.error, busy: answer.key !== key }
}
