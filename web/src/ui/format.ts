const DATE = new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' })
const NUMBER = new Intl.NumberFormat('en-US')

/** `2026-12-14` as `Dec 14, 2026`. */
export const formatDate = (iso: string) => DATE.format(new Date(`${iso}T00:00:00Z`))

export const formatCount = (n: number) => NUMBER.format(n)

export const plural = (n: number, one: string, many = `${one}s`) => `${formatCount(n)} ${n === 1 ? one : many}`

/** A wordlist's name without the part that every one of them shares. */
export const shortListName = (name: string) => name.replace(/\s*(crossword\s+)?word\s?list\s*$/i, '') || name
