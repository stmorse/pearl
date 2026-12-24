import { useEffect, useState } from 'react'
import { type AssistantState, reportOn } from '../../core/grid/assistant.ts'
import { currentSlot, type Editing } from '../../core/grid/editing.ts'
import { type Grid, layoutOf, slotText, withCells } from '../../core/grid/grid.ts'
import { pack } from '../../core/pack/service.ts'
import { words } from '../../core/words/service.ts'
import { AnswerDetails } from '../search/AnswerPanel.tsx'
import { Choice } from '../search/fields.tsx'
import { Autofill } from './Autofill.tsx'
import { Candidates } from './Candidates.tsx'
import { GridStats } from './GridStats.tsx'

interface Props {
  state: Editing
  assistance: AssistantState
  apply: (edit: (state: Editing) => Editing) => void
  tab: Tab
  setTab: (tab: Tab) => void
}

export type Tab = 'candidates' | 'clues' | 'stats'

/** Autofill, and everything about the selected entry and the grid. */
export function SidePanel({ state, assistance, apply, tab, setTab }: Props) {
  const { grid } = state
  const slot = currentSlot(state)
  // A candidate whose clues were asked for, until another entry is selected.
  const [inspected, setInspected] = useState<{ word: string; cells: string } | null>(null)
  const here = slot?.cells.join() ?? ''

  function answer(): string | null {
    if (!slot) return null
    const finished = (text: string) => (text.includes('?') ? null : text)
    const { fill } = assistance
    return (
      finished(slotText(grid, slot)) ??
      (inspected?.cells === here ? inspected.word : null) ??
      (fill.state === 'proposed' ? finished(slotText(withCells(grid, fill.letters), slot)) : null)
    )
  }

  return (
    <aside className="grid-panel" aria-label="Fill and details">
      <Autofill state={assistance} />
      <Choice
        label="What to show"
        options={[
          { value: 'candidates', label: 'Candidates' },
          { value: 'clues', label: 'Past clues' },
          { value: 'stats', label: 'Grid stats' },
        ]}
        value={tab}
        onChange={setTab}
      />
      <div className="grid-panel-body">
        {tab === 'candidates' && (
          <Candidates
            grid={grid}
            slot={slot}
            state={assistance}
            apply={apply}
            inspect={(word) => {
              setInspected({ word, cells: here })
              setTab('clues')
            }}
          />
        )}
        {tab === 'clues' && <Clues answer={answer()} />}
        {tab === 'stats' && <GridStats grid={grid} unlisted={unlisted(grid, assistance)} apply={apply} />}
      </div>
    </aside>
  )
}

function Clues({ answer }: { answer: string | null }) {
  useEffect(() => {
    words.start()
    pack.start()
  }, [])
  if (!answer) return <p className="muted">Finish this entry, or click a candidate’s uses, to see its past clues.</p>
  return (
    <>
      <h2>{answer}</h2>
      <AnswerDetails key={answer} answer={answer} />
    </>
  )
}

function unlisted(grid: Grid, { analysis }: AssistantState) {
  if (analysis?.grid !== grid) return []
  return layoutOf(grid).slots.filter(
    (slot) => !slotText(grid, slot).includes('?') && reportOn(analysis, slot)?.score === null,
  )
}
