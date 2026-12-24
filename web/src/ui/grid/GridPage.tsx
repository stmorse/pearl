import { type MouseEvent, useEffect, useRef, useState } from 'react'
import { clearLetters, currentSlot, redo, undo } from '../../core/grid/editing.ts'
import { BLOCK, slotName, slotText } from '../../core/grid/grid.ts'
import { assistant, editor } from '../../core/grid/service.ts'
import { Choice } from '../search/fields.tsx'
import { useStore } from '../useStore.ts'
import { ClueList } from './ClueList.tsx'
import { FEW, GridView, TIGHT } from './GridView.tsx'
import { PuzzleBar } from './PuzzleBar.tsx'
import { SidePanel, type Tab } from './SidePanel.tsx'

export function GridPage() {
  const state = useStore(editor.state)
  const assistance = useStore(assistant.state)
  const [clicks, setClicks] = useState<'select' | 'blocks'>('select')
  const [tab, setTab] = useState<Tab>('candidates')
  const gridRef = useRef<SVGSVGElement>(null)
  const toGrid = () => gridRef.current?.focus({ preventScroll: true })
  const slot = currentSlot(state)

  useEffect(() => {
    toGrid()
    assistant.start()
  }, [])

  const { analysis, fill, area } = assistance
  // An older analysis still beats a flicker, unless the blocks have moved.
  const sameShape =
    analysis !== null &&
    analysis.grid.width === state.grid.width &&
    analysis.grid.cells.length === state.grid.cells.length &&
    analysis.grid.cells.every((cell, i) => (cell === BLOCK) === (state.grid.cells[i] === BLOCK))
  const letters = sameShape ? analysis.letters : null

  return (
    <div className="grid-page">
      <h1 className="visually-hidden">Grid</h1>
      <PuzzleBar state={state} toGrid={toGrid} />
      <section className="grid-main">
        {/* Clicking a tool leaves the keyboard in the grid, so typing can go on. */}
        <div className="grid-tools" onMouseDown={(event: MouseEvent) => event.preventDefault()}>
          <Choice
            label="What a click does"
            options={[
              { value: 'select', label: 'Select' },
              { value: 'blocks', label: 'Blocks' },
            ]}
            value={clicks}
            onChange={setClicks}
          />
          <label>
            <input
              type="checkbox"
              checked={state.symmetric}
              onChange={(event) => editor.setSymmetric(event.target.checked)}
            />{' '}
            Symmetry
          </label>
          <span className="spacer" />
          <button type="button" className="action" disabled={!state.past.length} onClick={() => editor.apply(undo)}>
            Undo
          </button>
          <button type="button" className="action" disabled={!state.future.length} onClick={() => editor.apply(redo)}>
            Redo
          </button>
          <button type="button" className="action" onClick={() => editor.apply(clearLetters)}>
            Clear letters
          </button>
        </div>
        <p className="current-slot">
          {slot ? (
            <>
              <strong>{slotName(slot)}</strong> <span className="muted">{slot.cells.length} letters</span>{' '}
              <span className="pattern">{slotText(state.grid, slot)}</span>
            </>
          ) : (
            <span className="muted">
              {state.grid.cells[state.cursor] === BLOCK ? 'Block' : `No ${state.direction} entry here`}
            </span>
          )}
        </p>
        <GridView
          ref={gridRef}
          state={state}
          placingBlocks={clicks === 'blocks'}
          letters={letters}
          proposed={fill.state === 'proposed' ? fill.letters : null}
          area={area}
          apply={editor.apply}
          setArea={assistant.setArea}
          accept={assistant.accept}
          discard={assistant.discard}
        />
        <p className="legend muted">
          <span data-fit="few" /> {TIGHT + 1}–{FEW} letters work <span data-fit="tight" /> 1–{TIGHT} letters work{' '}
          <span data-fit="none">×</span> nothing works
        </p>
        <details className="shortcuts">
          <summary>Keyboard shortcuts</summary>
          <dl>
            {SHORTCUTS.map(([keys, what]) => (
              <div key={keys}>
                <dt>{keys}</dt>
                <dd>{what}</dd>
              </div>
            ))}
          </dl>
        </details>
        <ClueList state={state} onWrite={() => setTab('clues')} toGrid={toGrid} />
      </section>
      <SidePanel state={state} assistance={assistance} apply={editor.apply} tab={tab} setTab={setTab} />
    </div>
  )
}

const UNDO_KEY = /Mac|iP/.test(navigator.platform) ? '⌘Z / ⇧⌘Z' : 'Ctrl+Z / Ctrl+Y'

const SHORTCUTS = [
  ['Arrows', 'Move one square'],
  ['Space', 'Switch between across and down'],
  ['.', 'Add or remove a block'],
  ['Tab / Shift+Tab', 'Next or previous entry'],
  ['Shift+Arrows', 'Mark an area to fill (or drag)'],
  ['Enter / Esc', 'Accept or discard a fill'],
  ['Home / End', 'Start or end of the entry'],
  ['Backspace', 'Clear this square, or the one before'],
  [UNDO_KEY, 'Undo / redo'],
  ['Esc', 'Otherwise: unmark the area, then leave the grid'],
]
