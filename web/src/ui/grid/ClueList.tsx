import type { KeyboardEvent } from 'react'
import { entries } from '../../core/files/puzzle.ts'
import { currentSlot, goTo } from '../../core/grid/editing.ts'
import type { EditorState } from '../../core/grid/editor.ts'
import { type Direction, layoutOf } from '../../core/grid/grid.ts'
import { editor } from '../../core/grid/service.ts'
import { formatCount, plural } from '../format.ts'

const COLUMNS: [Direction, string][] = [
  ['across', 'Across'],
  ['down', 'Down'],
]

interface Props {
  state: EditorState
  /** Called when a clue is about to be written, to bring up its past clues. */
  onWrite: () => void
  toGrid: () => void
}

/** Every entry with a field for its clue. Writing one selects its entry in the grid. */
export function ClueList({ state, onWrite, toGrid }: Props) {
  const { slots } = layoutOf(state.grid)
  const all = entries(state)
  const current = currentSlot(state)
  const written = all.filter(({ clue }) => clue !== '').length

  return (
    <section className="clue-list" aria-labelledby="clue-list-title" onKeyDown={onKeyDown}>
      <h2 id="clue-list-title">
        Clues{' '}
        <span className="muted">
          {formatCount(written)} of {plural(all.length, 'entry', 'entries')}
        </span>
      </h2>
      <div className="clue-columns">
        {COLUMNS.map(([direction, title]) => (
          <div key={direction}>
            <h3>{title}</h3>
            <ol>
              {all.map(({ number, answer }, i) => {
                const slot = slots[i]
                if (slot.direction !== direction) return null
                const name = `${number} ${title}, ${answer}`
                const go = () => editor.apply((editing) => goTo(editing, slot))
                return (
                  <li key={number} data-current={slot === current || undefined}>
                    <span className="clue-number">{number}</span>
                    {answer.includes('?') ? (
                      <button
                        type="button"
                        className="unfinished"
                        aria-label={`Go to ${number} ${title}, not filled yet`}
                        onClick={() => {
                          go()
                          toGrid()
                        }}
                      >
                        {answer}
                      </button>
                    ) : (
                      <label>
                        <span className="clue-answer">{answer}</span>
                        <input
                          aria-label={`Clue for ${name}`}
                          value={state.clues[answer] ?? ''}
                          onFocus={() => {
                            go()
                            onWrite()
                          }}
                          onChange={(event) => editor.setClue(answer, event.target.value)}
                        />
                      </label>
                    )}
                  </li>
                )
              })}
            </ol>
          </div>
        ))}
      </div>
    </section>
  )
}

/** Enter goes to the next clue, Shift+Enter to the one before. */
function onKeyDown(event: KeyboardEvent<HTMLElement>) {
  // Enter also ends a word in an input method, as for Japanese.
  if (event.key !== 'Enter' || event.nativeEvent.isComposing || !(event.target instanceof HTMLInputElement)) return
  const fields = [...event.currentTarget.querySelectorAll('input')]
  fields[fields.indexOf(event.target) + (event.shiftKey ? -1 : 1)]?.focus()
  event.preventDefault()
}
