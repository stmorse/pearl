import { useEffect, useState } from 'react'
import { EngineClient } from '../core/engine/client.ts'

export type EngineStatus =
  | { state: 'loading' }
  | { state: 'ready'; version: string }
  | { state: 'failed'; reason: string }

/** Starts the engine worker and reports whether it loaded. */
export function useEngineStatus(): EngineStatus {
  const [status, setStatus] = useState<EngineStatus>({ state: 'loading' })

  useEffect(() => {
    const engine = new EngineClient()
    let current = true
    engine.version().then(
      (version) => current && setStatus({ state: 'ready', version }),
      (error: Error) => current && setStatus({ state: 'failed', reason: error.message }),
    )
    return () => {
      current = false
      engine.dispose()
    }
  }, [])

  return status
}
