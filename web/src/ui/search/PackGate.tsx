import type { ReactNode } from 'react'
import { pack } from '../../core/pack/service.ts'
import { useStore } from '../useStore.ts'

/** Shows its contents once the puzzle pack is open, and says what is going on until then. */
export function PackGate({ children }: { children: ReactNode }) {
  const status = useStore(pack.status)
  switch (status.state) {
    case 'ready':
      return children
    case 'idle':
    case 'connecting': {
      const share = status.state === 'connecting' ? status.loaded : null
      return (
        <p className="muted" role="status">
          {share === null ? 'Opening the puzzle pack…' : `Loading the puzzle pack… ${Math.round(share * 100)}%`}
        </p>
      )
    }
    case 'absent':
      return <p className="muted">Past clues need a puzzle pack, and none is connected.</p>
    case 'elsewhere':
      return (
        <div role="status">
          <p className="muted">The puzzle pack is open in another tab. Only one tab can use it at a time.</p>
          <button type="button" className="action" onClick={() => void pack.connect()}>
            Use it here
          </button>
        </div>
      )
    case 'failed':
      return (
        <div role="alert">
          <p className="problem">The puzzle pack couldn’t be opened: {status.reason}</p>
          <button type="button" className="action" onClick={() => void pack.connect()}>
            Try again
          </button>
        </div>
      )
  }
}
