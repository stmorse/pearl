import { useState } from 'react'
import { exportPuzzle, type Format } from '../../core/files/export.ts'
import type { EditorState } from '../../core/grid/editor.ts'

/** Saves the open puzzle as a file, and says what is missing from it. */
export function ExportMenu({ state }: { state: EditorState }) {
  const { id, title, author, grid, clues } = state
  const [result, setResult] = useState<{ of: unknown[]; text: string; failed: boolean } | null>(null)
  const now = [id, title, author, grid, clues]
  // The message is about the puzzle as it was, so any change takes it away.
  const shown = result?.of.every((part, i) => part === now[i]) ? result : null

  function run(format: Format) {
    const file = exportPuzzle(state, format)
    if (file.ok) download(file.name, new Blob([file.content], { type: file.type }))
    const text = file.ok ? [`Exported ${file.name}.`, ...file.notes].join(' ') : file.reason
    setResult({ of: now, text, failed: !file.ok })
  }

  return (
    <>
      <select className="export" aria-label="Export this puzzle" value="" onChange={(event) => run(event.target.value as Format)}>
        <option value="">Export…</option>
        <option value="puz">.puz (Across Lite)</option>
        <option value="ipuz">.ipuz</option>
      </select>
      <span className={shown?.failed ? 'export-result problem' : 'export-result muted'} role="status">
        {shown?.text}
      </span>
    </>
  )
}

function download(name: string, file: Blob) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = name
  link.click()
  // Some browsers read the file a little after the click.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}
