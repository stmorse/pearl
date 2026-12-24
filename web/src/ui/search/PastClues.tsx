import type { PastClue } from '../../core/pack/types.ts'
import { formatDate } from '../format.ts'

/** An answer's clues over the years. Each opens to show every date it ran. */
export function PastClues({ clues }: { clues: PastClue[] }) {
  return (
    <ul className="past-clues">
      {clues.map(({ text, dates }) => (
        <li key={text}>
          {dates.length === 1 ? (
            <div className="past-clue">
              <span>{text}</span>
              <span className="when">{formatDate(dates[0])}</span>
            </div>
          ) : (
            <details>
              <summary className="past-clue">
                <span>
                  {text} <span className="times">×{dates.length}</span>
                </span>
                <span className="when">{formatDate(dates[0])}</span>
              </summary>
              <p className="dates">{dates.map(formatDate).join(' · ')}</p>
            </details>
          )}
        </li>
      ))}
    </ul>
  )
}
