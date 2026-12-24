/**
 * Turn what the user typed into a full-text query, or null if there is nothing
 * to look for.
 *
 *   greek letter     clues containing both words, in any order
 *   "greek letter"   the exact phrase
 *   pengu*           words starting with those letters
 *
 * Every term is quoted, so characters that mean something to SQLite's query
 * language (AND, -, :, parentheses) are treated as ordinary text.
 */
export function matchExpression(input: string): string | null {
  const terms: string[] = []
  // A phrase in quotes (the closing one may not be typed yet), or a bare word.
  for (const [, phrase, phraseStar, word] of input.replace(/[“”]/g, '"').matchAll(/"([^"]*)(?:"(\*)?|$)|([^\s"]+)/g)) {
    const raw = phrase ?? word
    if (!/[\p{L}\p{N}]/u.test(raw)) continue
    const prefix = phraseStar === '*' || (word !== undefined && word.endsWith('*'))
    terms.push(`"${raw.replaceAll('*', ' ').trim()}"${prefix ? '*' : ''}`)
  }
  return terms.length > 0 ? terms.join(' ') : null
}
