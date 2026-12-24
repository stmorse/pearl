import { Fragment } from 'react'
import { editWords, search, select, sortWords } from '../../core/search.ts'
import { words } from '../../core/words/service.ts'
import type { SortKey, WordQuery, WordRow } from '../../core/words/types.ts'
import { formatCount, formatDate, plural, shortListName } from '../format.ts'
import { useLookup } from '../useLookup.ts'
import { useStore } from '../useStore.ts'
import { NumberField } from './fields.tsx'
import { WeekdaySpark } from './Weekdays.tsx'

const EXAMPLES = [
  { pattern: 'A??LE', meaning: 'five letters, starting with A and ending in LE' },
  { pattern: '*BIRD*', meaning: 'BIRD anywhere, with anything around it' },
  { pattern: '/^(.)(.).\\2\\1$/', meaning: 'a regular expression: five-letter palindromes' },
]

const ask = (query: WordQuery) => words.search(query)

export function WordSearch() {
  const { words: query, selected } = useStore(search)
  const status = useStore(words.status)
  const result = useLookup(query, ask)
  const lists = status.state === 'ready' ? status.lists : []
  const found = result.data?.state === 'found' ? result.data : null

  return (
    <>
      <div className="search-controls">
        <input
          className="query"
          type="text"
          aria-label="Pattern"
          placeholder="A??LE"
          autoFocus
          spellCheck={false}
          autoCapitalize="characters"
          autoComplete="off"
          value={query.pattern}
          onChange={(event) => editWords({ pattern: event.target.value })}
        />
        <NumberField label="Min length" max={99} value={query.minLength} onChange={(minLength) => editWords({ minLength })} />
        <NumberField label="Max length" max={99} value={query.maxLength} onChange={(maxLength) => editWords({ maxLength })} />
        <NumberField label="Min score" max={100} value={query.minScore} onChange={(minScore) => editWords({ minScore })} />
      </div>

      {status.state === 'loading' && (
        <p className="muted" role="status">
          Loading wordlists…
        </p>
      )}
      {status.state === 'failed' && (
        <div role="alert">
          <p className="problem">The wordlists couldn’t be loaded: {status.reason}</p>
          <button type="button" className="action" onClick={() => words.start()}>
            Try again
          </button>
        </div>
      )}
      {status.state === 'ready' && status.info.words === 0 && (
        <p className="muted">No wordlists are available on this copy of pearl.</p>
      )}

      {result.data?.state === 'invalid' && <p className="problem">{result.data.error}</p>}
      {result.data?.state === 'empty' && status.state === 'ready' && status.info.words > 0 && (
        <Hints words={status.info.words} unlisted={status.info.unlisted} />
      )}
      {found && (
        <>
          <p className="muted" role="status">
            {plural(found.total, 'word')}
          </p>
          {/* After a stopped search the lists reload; wait for them rather than show rows without scores. */}
          {found.total > 0 && status.state === 'ready' && (
            <WordTable
              rows={found.rows}
              listNames={lists.map((list) => list.name)}
              sort={query.sort}
              descending={query.descending}
              selected={selected}
            />
          )}
          {found.rows.length < found.total && (
            <button type="button" className="action" onClick={() => editWords({ limit: query.limit + 500 })}>
              Show more
            </button>
          )}
        </>
      )}
    </>
  )
}

function Hints({ words, unlisted }: { words: number; unlisted: number }) {
  return (
    <div className="hints">
      <p>
        Search {formatCount(words)} words. Use <kbd>?</kbd> for one letter and <kbd>*</kbd> for any number of letters.
      </p>
      <ul>
        {EXAMPLES.map(({ pattern, meaning }) => (
          <li key={pattern}>
            <button type="button" onClick={() => editWords({ pattern })}>
              {pattern}
            </button>{' '}
            <span className="muted">{meaning}</span>
          </li>
        ))}
      </ul>
      <p className="muted">
        A minimum score keeps words that any list rates at least that high.
        {unlisted > 0 && ` ${formatCount(unlisted)} past puzzle answers are in no list and have no score.`}
      </p>
    </div>
  )
}

interface WordTableProps {
  rows: WordRow[]
  listNames: string[]
  sort: SortKey
  descending: boolean
  selected: string | null
}

function WordTable({ rows, listNames, sort, descending, selected }: WordTableProps) {
  const heading = (key: SortKey, label: string, full?: string, numeric = true) => (
    <th
      scope="col"
      className={numeric ? 'numeric' : undefined}
      aria-sort={sort === key ? (descending ? 'descending' : 'ascending') : undefined}
    >
      <button type="button" title={full} onClick={() => sortWords(key)}>
        {label}
        <span className="arrow" aria-hidden="true">
          {sort === key ? (descending ? '▾' : '▴') : ''}
        </span>
      </button>
    </th>
  )

  return (
    <table className="results">
      <thead>
        <tr>
          {heading('word', 'Word', undefined, false)}
          {heading('length', 'Length')}
          {listNames.map((name, i) => (
            <Fragment key={name}>{heading(`score:${i}`, shortListName(name), `Score in ${name}`)}</Fragment>
          ))}
          {heading('uses', 'Uses')}
          {heading('lastDate', 'Last used')}
          <th scope="col">Mon–Sun</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ word, scores, usage }) => (
          <tr key={word} data-selected={word === selected || undefined} onClick={() => select(word)}>
            <th scope="row">
              <button type="button">{word}</button>
            </th>
            <td className="numeric">{word.length}</td>
            {scores.map((score, i) => (
              <td key={listNames[i]} className="numeric">
                {score ?? <span className="muted">–</span>}
              </td>
            ))}
            <td className="numeric">{usage ? formatCount(usage.uses) : <span className="muted">–</span>}</td>
            <td className="numeric">{usage && formatDate(usage.lastDate)}</td>
            <td>{usage && <WeekdaySpark counts={usage.weekdays} />}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
