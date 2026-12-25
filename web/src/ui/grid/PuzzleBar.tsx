import { useState } from 'react'
import type { EditorState } from '../../core/grid/editor.ts'
import type { PuzzleSummary } from '../../core/grid/library.ts'
import { canSave, editor } from '../../core/grid/service.ts'
import { PuzzleFiles } from './PuzzleFiles.tsx'

const SIZES = [15, 21]

interface Props {
  state: EditorState
  /** Put the keyboard back in the grid. */
  toGrid: () => void
}

/** The open puzzle's name, and switching between puzzles. */
export function PuzzleBar({ state, toGrid }: Props) {
  const { id, title, author, saving, puzzles } = state
  const [confirming, setConfirming] = useState<string | null>(null)

  return (
    <div className="puzzle-bar">
      <input
        className="puzzle-title"
        aria-label="Puzzle title"
        placeholder="Untitled puzzle"
        value={title}
        onChange={(event) => editor.rename(event.target.value)}
        onKeyDown={(event) => event.key === 'Enter' && toGrid()}
      />
      <input
        className="puzzle-author"
        aria-label="Author"
        placeholder="Author"
        value={author}
        onChange={(event) => editor.setAuthor(event.target.value)}
        onKeyDown={(event) => event.key === 'Enter' && toGrid()}
      />
      <select
        aria-label="Open a puzzle"
        value=""
        disabled={puzzles.every((puzzle) => puzzle.id === id)}
        onChange={(event) => {
          editor.open(event.target.value)
          toGrid()
        }}
      >
        <option value="">Open…</option>
        {puzzles
          .filter((puzzle) => puzzle.id !== id)
          .map((puzzle) => (
            <option key={puzzle.id} value={puzzle.id}>
              {describe(puzzle)}
            </option>
          ))}
      </select>
      <PuzzleFiles state={state} toGrid={toGrid} />
      {SIZES.map((size) => (
        <button
          key={size}
          type="button"
          className="action"
          onClick={() => {
            editor.create(size)
            toGrid()
          }}
        >
          New {size}×{size}
        </button>
      ))}
      {saving !== 'new' &&
        (confirming === id ? (
          <span className="confirm" role="group" aria-label="Confirm deleting">
            Delete this puzzle for good?
            <button
              type="button"
              className="action danger"
              onClick={() => {
                setConfirming(null)
                editor.remove()
                toGrid()
              }}
            >
              Delete
            </button>
            <button type="button" className="action" autoFocus onClick={() => setConfirming(null)}>
              Keep
            </button>
          </span>
        ) : (
          <button type="button" className="action" onClick={() => setConfirming(id)}>
            Delete…
          </button>
        ))}
      <span className={saving === 'failed' || !canSave ? 'problem' : 'muted'} role="status">
        {!canSave
          ? 'This browser is blocking storage: nothing will be saved'
          : saving === 'failed'
            ? 'Could not save: browser storage may be full'
            : saving === 'saved'
              ? 'Saved in this browser'
              : ''}
      </span>
    </div>
  )
}

const DAY = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' })

function describe({ title, width, height, updated }: PuzzleSummary): string {
  return `${title.trim() || 'Untitled'} (${width}×${height}, ${DAY.format(new Date(updated))})`
}
