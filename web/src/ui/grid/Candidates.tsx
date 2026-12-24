import { useEffect } from 'react'
import type { Candidate } from '../../core/engine/protocol.ts'
import { type AssistantState, reportOn } from '../../core/grid/assistant.ts'
import { type Editing, place } from '../../core/grid/editing.ts'
import { type Grid, type Slot, slotText } from '../../core/grid/grid.ts'
import { words } from '../../core/words/service.ts'
import { formatCount, plural } from '../format.ts'
import { useLookup } from '../useLookup.ts'
import { useStore } from '../useStore.ts'

interface Props {
  grid: Grid
  slot: Slot | undefined
  state: AssistantState
  apply: (edit: (state: Editing) => Editing) => void
  /** Show a word's past clues. */
  inspect: (word: string) => void
}

const findAll = (all: string[]) => words.lookupAll(all)

/** Words that fit the selected entry. */
export function Candidates({ grid, slot, state, apply, inspect }: Props) {
  useEffect(() => words.start(), [])

  const { engine, analysis, minScore } = state
  if (engine.state === 'absent' || engine.state === 'failed') {
    return <p className="muted">Candidates need the fill engine.</p>
  }
  if (!slot) return <p className="muted">Select an entry to see what fits.</p>
  const report = reportOn(analysis, slot)
  if (!report) return <p className="muted">{engine.state === 'ready' ? 'Looking…' : 'Loading the wordlist…'}</p>

  const text = slotText(grid, slot)
  if (!text.includes('?')) {
    return (
      <p>
        <strong>{text}</strong>{' '}
        {report.score === null ? 'is not in the wordlist.' : `is finished. It scores ${report.score}.`}{' '}
        <button type="button" className="go" onClick={() => inspect(text)}>
          Past clues
        </button>
      </p>
    )
  }
  if (report.dead) {
    return (
      <p>
        No word scoring {minScore ?? 0} or more fits here, given the entries that cross it. Change a letter or a block,
        or lower the minimum score.
      </p>
    )
  }
  return (
    <>
      <p className="muted">
        {report.count > report.best.length
          ? `The best ${report.best.length} of ${formatCount(report.count)} words that fit`
          : `${plural(report.count, 'word')} that ${report.count === 1 ? 'fits' : 'fit'}`}
      </p>
      <CandidateTable
        candidates={report.best}
        choose={(word) => apply((editing) => place(editing, slot, word))}
        inspect={inspect}
      />
    </>
  )
}

interface TableProps {
  candidates: Candidate[]
  choose: (word: string) => void
  inspect: (word: string) => void
}

function CandidateTable({ candidates, choose, inspect }: TableProps) {
  const known = useLookup(
    candidates.map(({ word }) => word),
    findAll,
  )
  const status = useStore(words.status)
  const counted = status.state === 'ready' && status.info.hasUsage && known.data !== null && !known.busy
  const uses = new Map(known.data?.flatMap((row) => (row?.usage ? [[row.word, row.usage.uses] as const] : [])))
  // Not knowing is not the same as never used.
  const usesOf = (word: string) => (counted ? (uses.get(word) ?? 0) : null)

  return (
    <div className="candidates">
      <table className="results">
        <thead>
          <tr>
            <th scope="col">Word</th>
            <th scope="col" className="numeric">
              Score
            </th>
            <th scope="col" className="numeric" title="Times used in NYT puzzles. Click one for its clues.">
              Uses
            </th>
            <th scope="col" className="numeric" title="The fewest words this would leave any one crossing entry">
              Leaves
            </th>
          </tr>
        </thead>
        <tbody>
          {candidates.map(({ word, score, leaves }) => (
            <tr key={word} onClick={() => choose(word)}>
              <th scope="row">
                <button type="button" title={`Put ${word} in the grid`}>
                  {word}
                </button>
              </th>
              <td className="numeric">{score}</td>
              <td className="numeric">
                <button
                  type="button"
                  className="go"
                  aria-label={`Past clues for ${word}, used ${usesOf(word) ?? 'an unknown number of'} times`}
                  onClick={(event) => {
                    event.stopPropagation()
                    inspect(word)
                  }}
                >
                  {counted ? formatCount(usesOf(word)!) : '–'}
                </button>
              </td>
              <td className="numeric">{leaves === null ? '' : formatCount(leaves)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
