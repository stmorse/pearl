import { type ReactNode, useMemo } from 'react'
import { type Editing, goTo, pick } from '../../core/grid/editing.ts'
import { type Grid, type Slot, slotName, slotText } from '../../core/grid/grid.ts'
import { gridStats } from '../../core/grid/stats.ts'
import { plural } from '../format.ts'

/** The most words the New York Times accepts, by grid size. */
const WORD_LIMITS: Record<string, string> = {
  '15×15': 'NYT limit 78, or 72 themeless',
  '21×21': 'NYT limit 140',
}

interface Props {
  grid: Grid
  /** Finished entries the fill engine's wordlist does not have. */
  unlisted: Slot[]
  apply: (edit: (state: Editing) => Editing) => void
}

export function GridStats({ grid, unlisted, apply }: Props) {
  const stats = useMemo(() => gridStats(grid), [grid])
  const limit = WORD_LIMITS[`${grid.width}×${grid.height}`]
  const slotButton = (slot: Slot) => (
    <button key={slotName(slot)} type="button" className="go" onClick={() => apply((state) => goTo(state, slot))}>
      {slotName(slot)}
    </button>
  )

  const problems: { key: string; text: string; links?: ReactNode }[] = []
  if (stats.divided) problems.push({ key: 'divided', text: 'Blocks cut the grid into separate pieces.' })
  if (stats.unchecked.length > 0) {
    problems.push({
      key: 'unchecked',
      text: `${plural(stats.unchecked.length, 'square')} in only one entry, or none.`,
      links: (
        <button
          type="button"
          className="go"
          onClick={() => apply((state) => (state.cursor === stats.unchecked[0] ? state : pick(state, stats.unchecked[0])))}
        >
          Show {stats.unchecked.length === 1 ? 'it' : 'the first'}
        </button>
      ),
    })
  }
  if (stats.twoLetter.length > 0) {
    problems.push({
      key: 'two',
      text: `${plural(stats.twoLetter.length, 'two-letter entry', 'two-letter entries')}.`,
      links: stats.twoLetter.slice(0, 6).map(slotButton),
    })
  }
  for (const { answer, slots } of stats.duplicates) {
    problems.push({ key: `same-${answer}`, text: `${answer} appears ${slots.length} times.`, links: slots.map(slotButton) })
  }
  for (const slot of unlisted) {
    const answer = slotText(grid, slot)
    problems.push({ key: `unlisted-${slotName(slot)}`, text: `${answer} is not in the wordlist.`, links: slotButton(slot) })
  }

  return (
    <>
      <dl className="scores">
        <div>
          <dt>Words{limit && <small>{limit}</small>}</dt>
          <dd>{stats.words}</dd>
        </div>
        <div>
          <dt>Blocks</dt>
          <dd>{stats.blocks}</dd>
        </div>
        <div>
          <dt>Letters filled</dt>
          <dd>
            {stats.filled} of {stats.open}
          </dd>
        </div>
        <div>
          <dt>Average word length</dt>
          <dd>{stats.averageLength.toFixed(2)}</dd>
        </div>
      </dl>

      <h3>Checks</h3>
      {problems.length === 0 ? (
        <p className="muted">No problems found.</p>
      ) : (
        <ul className="checks">
          {problems.map(({ key, text, links }) => (
            <li key={key}>
              {text} {links}
            </li>
          ))}
        </ul>
      )}

      <h3>Words by length</h3>
      <ul className="lengths">
        {stats.lengths.map(({ length, count }) => (
          <li key={length}>
            <span className="muted">{length} letters</span> {count}
          </li>
        ))}
      </ul>
    </>
  )
}
