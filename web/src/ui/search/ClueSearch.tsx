import { pack } from '../../core/pack/service.ts'
import type { ClueMatch, ClueQuery } from '../../core/pack/types.ts'
import { editClues, search, select } from '../../core/search.ts'
import { formatCount, formatDate, plural } from '../format.ts'
import { useLookup } from '../useLookup.ts'
import { useStore } from '../useStore.ts'
import { UsageSummary } from './AnswerPanel.tsx'
import { Choice, NumberField } from './fields.tsx'
import { PackGate } from './PackGate.tsx'
import { PastClues } from './PastClues.tsx'

const TYPING_PAUSE_MS = 150

const findClues = (query: ClueQuery) => pack.searchClues(query)
const findHistory = (answer: string) => pack.history(answer)

export function ClueSearch() {
  const { clues } = useStore(search)
  const byText = clues.by === 'text'
  return (
    <>
      <div className="search-controls">
        <input
          key={clues.by}
          className="query"
          type="text"
          aria-label={byText ? 'Words in the clue' : 'Answer'}
          placeholder={byText ? 'greek letter' : 'ERA'}
          autoFocus
          spellCheck={false}
          autoComplete="off"
          value={byText ? clues.text : clues.answer}
          onChange={(event) => editClues(byText ? { text: event.target.value } : { answer: event.target.value })}
        />
        <Choice
          label="Search by"
          options={[
            { value: 'text', label: 'Clue text' },
            { value: 'answer', label: 'Answer' },
          ]}
          value={clues.by}
          onChange={(by) => editClues({ by })}
        />
        {byText && (
          <>
            <NumberField label="Min length" max={99} value={clues.minLength} onChange={(minLength) => editClues({ minLength })} />
            <NumberField label="Max length" max={99} value={clues.maxLength} onChange={(maxLength) => editClues({ maxLength })} />
          </>
        )}
      </div>
      <PackGate>{byText ? <ByText /> : <ByAnswer />}</PackGate>
    </>
  )
}

function ByText() {
  const { clues, selected } = useStore(search)
  const { text, minLength, maxLength, limit } = clues
  const { data, error, busy } = useLookup({ text, minLength, maxLength, limit }, findClues, TYPING_PAUSE_MS)

  if (error) return <p className="problem">{error}</p>
  if (!data) return null
  if (data.state === 'empty') return <Hints />
  return (
    <>
      <p className="muted" role="status">
        {plural(data.total, 'answer')}
        {busy && ' · searching…'}
      </p>
      <ol className="clue-matches">
        {data.rows.map((row) => (
          <Match key={row.answer} row={row} selected={row.answer === selected} />
        ))}
      </ol>
      {data.rows.length < data.total && (
        <button type="button" className="action" onClick={() => editClues({ limit: limit + 100 })}>
          Show more
        </button>
      )}
    </>
  )
}

function Match({ row, selected }: { row: ClueMatch; selected: boolean }) {
  const hidden = row.distinct - row.clues.length
  return (
    <li data-selected={selected || undefined} onClick={() => select(row.answer)}>
      <button type="button">{row.answer}</button>
      <span className="numeric" title={plural(row.uses, 'matching use')}>
        {formatCount(row.uses)}
      </span>
      <ul>
        {row.clues.map(({ text, uses }) => (
          <li key={text}>
            {text}
            {uses > 1 && <span className="times"> ×{uses}</span>}
          </li>
        ))}
        {hidden > 0 && <li className="muted">and {plural(hidden, 'more matching clue')}</li>}
      </ul>
    </li>
  )
}

function ByAnswer() {
  const answer = useStore(search).clues.answer.replace(/[\s\-'’]/g, '').toUpperCase()
  const { data, error, busy } = useLookup(answer || null, findHistory, TYPING_PAUSE_MS)

  if (answer === '') return <Hints />
  if (error) return <p className="problem">{error}</p>
  if (!data) return busy ? null : <p className="muted">{answer} isn’t in the puzzle archive.</p>
  return (
    <div className="by-answer">
      <UsageSummary usage={data.usage} />
      <p className="muted" role="status">
        {plural(data.clues.length, 'different clue')}
      </p>
      <PastClues clues={data.clues} />
    </div>
  )
}

function Hints() {
  const status = useStore(pack.status)
  return (
    <div className="hints">
      {status.state === 'ready' && (
        <p>
          Search the clues of {plural(status.info.puzzles, 'puzzle')}, {formatDate(status.info.firstDate)} to{' '}
          {formatDate(status.info.lastDate)}.
        </p>
      )}
      <ul className="muted">
        <li>
          <kbd>greek letter</kbd> finds clues with both words, in any order
        </li>
        <li>
          <kbd>"greek letter"</kbd> finds the exact phrase
        </li>
        <li>
          <kbd>pengu*</kbd> finds words that start with those letters
        </li>
        <li>Search by answer to see every clue it has had.</li>
      </ul>
    </div>
  )
}
