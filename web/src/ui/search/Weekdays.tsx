import { formatCount } from '../format.ts'

const NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/** Seven tiny bars for a table row, scaled to the row's own busiest day. */
export function WeekdaySpark({ counts }: { counts: number[] }) {
  const most = Math.max(...counts, 1)
  const summary = NAMES.map((name, day) => `${name} ${formatCount(counts[day])}`).join(', ')
  return (
    <span className="spark" role="img" aria-label={summary} title={summary}>
      {counts.map((count, day) => (
        <span key={NAMES[day]} style={{ height: `${(count / most) * 100}%` }} />
      ))}
    </span>
  )
}

/** The same counts, large enough to label. */
export function WeekdayChart({ counts }: { counts: number[] }) {
  const most = Math.max(...counts, 1)
  return (
    <ul className="weekdays" aria-label="Uses by day of the week">
      {counts.map((count, day) => (
        <li key={NAMES[day]}>
          <span className="count">{formatCount(count)}</span>
          <span className="bar" style={{ height: `${(count / most) * 3}rem` }} aria-hidden="true" />
          <span className="day">{NAMES[day]}</span>
        </li>
      ))}
    </ul>
  )
}
