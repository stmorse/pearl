import type { Database } from '@sqlite.org/sqlite-wasm'
import { matchExpression } from './match.ts'
import type { AnswerHistory, ClueMatch, ClueQuery, ClueResult, PackInfo, PastClue } from './types.ts'

/** Must equal SCHEMA_VERSION in the pipeline's db.py. */
export const PACK_SCHEMA_VERSION = 1
/** PACK_APPLICATION_ID in the pipeline's export.py. */
const PACK_APPLICATION_ID = 0x5045524c
const CLUES_SHOWN = 3
const NO_CLUE = '(no clue on record)'

type Db = Pick<Database, 'selectObjects' | 'selectObject' | 'selectValue'>
type Row = Record<string, never>

/** Check that an open database is a pack this version of the app can read. */
export function readInfo(db: Db): PackInfo {
  if (Number(db.selectValue('PRAGMA application_id')) !== PACK_APPLICATION_ID) {
    throw new Error('this file is not a pearl puzzle pack')
  }
  const version = Number(db.selectValue('PRAGMA user_version'))
  if (version !== PACK_SCHEMA_VERSION) {
    throw new Error(
      `this puzzle pack uses format ${version}, but the app reads format ${PACK_SCHEMA_VERSION}; rebuild it with "pearl pack build"`,
    )
  }
  const meta = Object.fromEntries(
    db.selectObjects('SELECT key, value FROM meta').map((row) => [row.key, String(row.value)]),
  )
  return { puzzles: Number(meta.puzzles), firstDate: meta.first_date, lastDate: meta.last_date }
}

/** Every past clue for an answer, or null if it has never been used. */
export function answerHistory(db: Db, answer: string): AnswerHistory | null {
  const found = db.selectObject('SELECT * FROM answers WHERE answer = ?', [answer]) as Row | undefined
  if (!found) return null

  const uses = db.selectObjects(
    `SELECT c.text, p.date
       FROM entries e
       JOIN puzzles p ON p.id = e.puzzle_id
       LEFT JOIN clues c ON c.id = e.clue_id
      WHERE e.answer_id = ?
      ORDER BY p.date DESC`,
    [found.id],
  ) as { text: string | null; date: string }[]

  const byText = new Map<string, PastClue>()
  for (const { text, date } of uses) {
    const label = text || NO_CLUE
    const clue = byText.get(label)
    if (clue) clue.dates.push(date)
    else byText.set(label, { text: label, dates: [date] })
  }
  // Insertion order is newest first, and the sort is stable.
  const clues = [...byText.values()].sort((a, b) => b.dates.length - a.dates.length)

  return {
    answer,
    usage: {
      uses: found.uses,
      modernUses: found.modern_uses,
      firstDate: found.first_date,
      lastDate: found.last_date,
      weekdays: [found.mon, found.tue, found.wed, found.thu, found.fri, found.sat, found.sun],
    },
    clues,
  }
}

// CROSS JOIN fixes the order: start from the matching clues, never from a scan of entries.
const HITS = `WITH hits AS MATERIALIZED (SELECT rowid AS clue_id FROM clues_fts WHERE clues_fts MATCH ?1)`

// Clues are grouped by text because one text can be stored twice, with and
// without formatting.
/** Answers whose clues match, the most frequent first, each with sample clues. */
export function searchClues(db: Db, query: ClueQuery): ClueResult {
  const match = matchExpression(query.text)
  if (match === null) return { state: 'empty' }

  const answers = db.selectObjects(
    `${HITS}
     SELECT a.id, a.answer, count(*) AS uses, count(*) OVER () AS total
       FROM hits CROSS JOIN entries e ON e.clue_id = hits.clue_id
       CROSS JOIN answers a ON a.id = e.answer_id
      WHERE length(a.answer) BETWEEN ?2 AND ?3
      GROUP BY a.id
      ORDER BY uses DESC, a.answer
      LIMIT ?4`,
    [match, query.minLength ?? 0, query.maxLength ?? 1000, query.limit],
  ) as { id: number; answer: string; uses: number; total: number }[]
  if (answers.length === 0) return { state: 'found', total: 0, rows: [] }

  const rows = new Map<number, ClueMatch>(
    answers.map(({ id, answer, uses }) => [id, { answer, uses, distinct: 0, clues: [] }]),
  )
  const clues = db.selectObjects(
    `${HITS}
     SELECT e.answer_id, c.text, count(*) AS uses
       FROM hits CROSS JOIN entries e ON e.clue_id = hits.clue_id
       CROSS JOIN clues c ON c.id = e.clue_id
      WHERE e.answer_id IN (SELECT value FROM json_each(?2))
      GROUP BY e.answer_id, c.text
      ORDER BY uses DESC, max(c.id) DESC`,
    [match, JSON.stringify([...rows.keys()])],
  ) as { answer_id: number; text: string; uses: number }[]
  for (const { answer_id, text, uses } of clues) {
    const row = rows.get(answer_id)!
    row.distinct++
    if (row.clues.length < CLUES_SHOWN) row.clues.push({ text, uses })
  }
  return { state: 'found', total: answers[0].total, rows: [...rows.values()] }
}
