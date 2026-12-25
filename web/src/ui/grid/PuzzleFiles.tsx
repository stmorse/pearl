import { type ChangeEvent, useRef, useState } from 'react'
import { exportPuzzle, type Format } from '../../core/files/export.ts'
import { importPuzzle } from '../../core/files/import.ts'
import type { EditorState } from '../../core/grid/editor.ts'
import { editor } from '../../core/grid/service.ts'

interface Props {
  state: EditorState
  toGrid: () => void
}

/** What a message is about. Once any of it changes, the message is out of date. */
const subject = ({ id, title, author, grid, clues }: EditorState): unknown[] => [id, title, author, grid, clues]

/** Opening puzzles from files and saving them to files. */
export function PuzzleFiles({ state, toGrid }: Props) {
  const picker = useRef<HTMLInputElement>(null)
  const [result, setResult] = useState<{ of: unknown[]; text: string; failed: boolean } | null>(null)
  const now = subject(state)
  const shown = result?.of.every((part, i) => part === now[i]) ? result : null

  function report(failed: boolean, ...text: string[]) {
    setResult({ of: subject(editor.state.get()), text: text.join(' '), failed })
  }

  function save(format: Format) {
    const file = exportPuzzle(state, format)
    if (!file.ok) return report(true, file.reason)
    download(file.name, new Blob([file.content], { type: file.type }))
    report(false, `Exported ${file.name}.`, ...file.notes)
  }

  async function open(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target
    const file = input.files?.[0]
    if (!file) return
    const bytes = await file.arrayBuffer().catch(() => null)
    input.value = '' // So that the same file can be chosen again.
    if (!bytes) return report(true, `Could not read ${file.name}.`)
    const found = importPuzzle(new Uint8Array(bytes))
    if (!found.ok) return report(true, `${file.name}:`, found.reason)
    editor.add(found.puzzle)
    report(false, `Imported ${file.name}.`, ...found.notes)
    toGrid()
  }

  return (
    <>
      <button type="button" className="action" onClick={() => picker.current?.click()}>
        Import…
      </button>
      <input ref={picker} type="file" accept=".puz,.ipuz" hidden aria-label="Puzzle file" onChange={open} />
      <select
        aria-label="Export this puzzle"
        value=""
        onChange={(event) => save(event.target.value as Format)}
      >
        <option value="">Export…</option>
        <option value="puz">.puz (Across Lite)</option>
        <option value="ipuz">.ipuz</option>
      </select>
      <span className={shown?.failed ? 'file-result problem' : 'file-result muted'} role="status">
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
