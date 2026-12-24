import { useEffect, useState } from 'react'
import { type AssistantState, FILL_LIMIT_MS, type FillState } from '../../core/grid/assistant.ts'
import { assistant } from '../../core/grid/service.ts'
import { NumberField } from '../search/fields.tsx'

/** Starting a fill, and what came of it. */
export function Autofill({ state }: { state: AssistantState }) {
  const { engine, minScore, area, fill } = state
  const ready = engine.state === 'ready'

  return (
    <section className="autofill" aria-label="Autofill">
      <div className="autofill-start">
        <NumberField label="Min score" max={100} value={minScore} onChange={assistant.setMinScore} />
        {fill.state === 'running' ? (
          <button type="button" className="action" onClick={assistant.stop}>
            Stop
          </button>
        ) : (
          <button type="button" className="action primary" disabled={!ready} onClick={() => assistant.fill()}>
            {area ? 'Fill marked area' : 'Fill grid'}
          </button>
        )}
        {area && fill.state !== 'running' && (
          <button type="button" className="action" onClick={() => assistant.setArea(null)}>
            Unmark
          </button>
        )}
      </div>

      {engine.state === 'absent' && (
        <p className="muted">No wordlists are available on this copy of pearl, so autofill and candidates are off.</p>
      )}
      {engine.state === 'failed' && (
        <div role="alert">
          <p className="problem">The fill engine stopped working: {engine.reason}</p>
          <button type="button" className="action" onClick={assistant.start}>
            Start it again
          </button>
        </div>
      )}
      {ready && fill.state === 'idle' && !area && (
        <p className="muted">Drag across squares, or press Shift with an arrow, to fill just an area.</p>
      )}
      <Outcome fill={fill} />
    </section>
  )
}

function Outcome({ fill }: { fill: FillState }) {
  if (fill.state === 'idle') return null
  const what = fill.area ? 'area' : 'grid'

  if (fill.state === 'running') {
    return (
      <p role="status">
        Filling the {what}… <Elapsed />
      </p>
    )
  }

  if (fill.state === 'proposed') {
    return (
      <div role="status">
        <p>Here is a fill for the {what}. Your letters are unchanged.</p>
        {fill.rest === 'stuck' && <p className="problem">With this in place, the rest of the grid can’t be filled.</p>}
        {fill.rest === 'unknown' && (
          <p className="muted">There wasn’t time to check that the rest can still be filled.</p>
        )}
        <div className="buttons">
          <button type="button" className="action primary" onClick={assistant.accept}>
            Accept
          </button>
          <button type="button" className="action" onClick={() => assistant.fill(fill.area)}>
            Try another
          </button>
          <button type="button" className="action" onClick={assistant.discard}>
            Discard
          </button>
        </div>
      </div>
    )
  }

  if (fill.reason === 'nothing-to-fill') {
    return (
      <p role="status">
        {fill.area
          ? 'No unfinished entry fits inside the marked area. Mark a larger one.'
          : 'Every entry is already finished.'}
      </p>
    )
  }
  const lower = Math.max(fill.minScore - 10, 0)
  return (
    <div role="status">
      <p>
        {fill.reason === 'impossible'
          ? `No fill exists for this ${what} with words scoring ${fill.minScore} or more.`
          : `No fill turned up in ${FILL_LIMIT_MS / 1000} seconds with words scoring ${fill.minScore} or more. There may still be one.`}
      </p>
      <div className="buttons">
        {fill.minScore > 0 && (
          <button
            type="button"
            className="action primary"
            onClick={() => {
              assistant.setMinScore(lower)
              assistant.fill(fill.area)
            }}
          >
            Try at {lower}
          </button>
        )}
        {fill.reason === 'out-of-time' && (
          <button type="button" className="action" onClick={() => assistant.fill(fill.area)}>
            Try again
          </button>
        )}
      </div>
    </div>
  )
}

function Elapsed() {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setSeconds((n) => n + 1), 1000)
    return () => clearInterval(timer)
  }, [])
  return (
    <span className="muted">
      {seconds} of up to {FILL_LIMIT_MS / 1000} s
    </span>
  )
}
