import type { Usage } from './types.ts'

/**
 * An entry reduced to the letters that go in a grid, or null if it can't be:
 * entries with digits or non-Latin letters, and single letters, are left out.
 */
export function gridLetters(entry: string): string | null {
  const plain = entry.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase()
  if (/[^A-Z]/.test(plain)) {
    if (/[\p{L}\p{N}]/u.test(plain.replace(/[A-Z]/g, ''))) return null
    const letters = plain.replace(/[^A-Z]/g, '')
    return letters.length > 1 ? letters : null
  }
  return plain.length > 1 ? plain : null
}

/**
 * Read a `word;score` list. When entries differ only in spacing or case, the
 * highest score wins.
 */
export function parseWordlist(text: string): Map<string, number> {
  const scores = new Map<string, number>()
  for (const line of text.split('\n')) {
    const at = line.lastIndexOf(';')
    if (at < 1) continue
    const score = Number.parseInt(line.slice(at + 1), 10)
    const word = gridLetters(line.slice(0, at))
    if (word === null || Number.isNaN(score)) continue
    const known = scores.get(word)
    if (known === undefined || score > known) scores.set(word, score)
  }
  return scores
}

const STATS_HEADER = 'answer\tuses\tmodern_uses\tfirst_date\tlast_date\tmon\ttue\twed\tthu\tfri\tsat\tsun'

/** Read the file written by `pearl stats export`. */
export function parseStats(text: string): Map<string, Usage> {
  const [header, ...lines] = text.split('\n')
  if (header.trimEnd() !== STATS_HEADER) throw new Error('the answer statistics file has an unexpected format')
  const usage = new Map<string, Usage>()
  for (const line of lines) {
    if (line === '') continue
    const [answer, uses, modernUses, firstDate, lastDate, ...weekdays] = line.split('\t')
    if (answer.length < 2) continue
    usage.set(answer, {
      uses: Number(uses),
      modernUses: Number(modernUses),
      firstDate,
      lastDate,
      weekdays: weekdays.map(Number),
    })
  }
  return usage
}
