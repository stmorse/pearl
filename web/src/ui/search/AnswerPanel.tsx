import { pack } from '../../core/pack/service.ts'
import { select } from '../../core/search.ts'
import { words } from '../../core/words/service.ts'
import type { Usage } from '../../core/words/types.ts'
import { formatCount, formatDate, plural } from '../format.ts'
import { useLookup } from '../useLookup.ts'
import { useStore } from '../useStore.ts'
import { PackGate } from './PackGate.tsx'
import { PastClues } from './PastClues.tsx'
import { WeekdayChart } from './Weekdays.tsx'

const findWord = (word: string) => words.lookup(word)
const findHistory = (answer: string) => pack.history(answer)

/** The Search page's side panel. */
export function AnswerPanel({ answer }: { answer: string }) {
  return (
    <aside className="answer-panel" aria-label={`Details for ${answer}`}>
      <header>
        <h2>{answer}</h2>
        <button type="button" className="close" aria-label="Close details" onClick={() => select(null)}>
          ×
        </button>
      </header>
      <AnswerDetails answer={answer} />
    </aside>
  )
}

/** Everything known about one answer. */
export function AnswerDetails({ answer }: { answer: string }) {
  const wordStatus = useStore(words.status)
  const packReady = useStore(pack.status).state === 'ready'
  const word = useLookup(answer, findWord)
  const history = useLookup(packReady ? answer : null, findHistory)
  const lists = wordStatus.state === 'ready' ? wordStatus.lists : []
  const usage = word.data?.usage ?? history.data?.usage ?? null

  return (
    <>
      {lists.length > 0 && (
        <dl className="scores">
          {lists.map((list, i) => (
            <div key={list.id}>
              <dt>{list.name}</dt>
              <dd>{word.data?.scores[i] ?? <span className="muted">not listed</span>}</dd>
            </div>
          ))}
        </dl>
      )}

      {usage ? (
        <UsageSummary usage={usage} />
      ) : (
        !word.busy && !history.busy && <p className="muted">Not found in the puzzle archive.</p>
      )}

      <h3>Past clues</h3>
      <PackGate>
        {history.error && <p className="problem">{history.error}</p>}
        {history.data && <PastClues clues={history.data.clues} />}
        {!history.busy && !history.data && !history.error && <p className="muted">None on record.</p>}
      </PackGate>
    </>
  )
}

export function UsageSummary({ usage }: { usage: Usage }) {
  return (
    <section className="usage">
      <p>
        <strong>{plural(usage.uses, 'use')}</strong>, {formatCount(usage.modernUses)} since the Shortz era began in
        November 1993
        <br />
        <span className="muted">
          {usage.firstDate === usage.lastDate
            ? formatDate(usage.firstDate)
            : `${formatDate(usage.firstDate)} to ${formatDate(usage.lastDate)}`}
        </span>
      </p>
      <WeekdayChart counts={usage.weekdays} />
    </section>
  )
}
