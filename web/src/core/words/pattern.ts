// What the user types to search for words, turned into a test on each word.
//
//   A??LE       ? (or .) is exactly one letter
//   *BIRD*      * is any run of letters, including none
//   /^[^E]+$/   slashes make it a regular expression, matched anywhere in the word
//
// Spaces, hyphens, and apostrophes are ignored, so "ice c*" finds ICECREAM.

export type Pattern =
  | {
      ok: true
      regex: RegExp
      /** The only length that can match, when the pattern fixes it. */
      length: number | null
    }
  | { ok: false; error: string }

/** Returns null when there is nothing to search for yet. */
export function parsePattern(input: string): Pattern | null {
  const text = input.trim()
  if (text === '') return null
  return text.startsWith('/') ? parseRegex(text) : parseWildcards(text)
}

function parseRegex(text: string): Pattern | null {
  // The closing slash is optional, so results appear while it is being typed.
  const source = text.length > 1 && text.endsWith('/') && !text.endsWith('\\/') ? text.slice(1, -1) : text.slice(1)
  if (source === '') return null
  try {
    return { ok: true, regex: new RegExp(source, 'i'), length: null }
  } catch (error) {
    const detail = error instanceof Error ? error.message.replace(/^.*: /, '') : String(error)
    return { ok: false, error: `That regular expression isn't complete: ${detail}.` }
  }
}

function parseWildcards(text: string): Pattern | null {
  const pattern = text.toUpperCase().replace(/[\s\-'’]/g, '').replaceAll('.', '?')
  if (pattern === '') return null
  const stray = pattern.match(/[^A-Z?*]/u)
  if (stray) {
    return {
      ok: false,
      error: `"${stray[0]}" can't be used in a pattern. Use letters, ? for one letter, and * for any letters, or put slashes around a regular expression.`,
    }
  }
  const source = pattern.replace(/\*+/g, '[A-Z]*').replaceAll('?', '[A-Z]')
  return {
    ok: true,
    regex: new RegExp(`^${source}$`),
    length: pattern.includes('*') ? null : pattern.length,
  }
}
