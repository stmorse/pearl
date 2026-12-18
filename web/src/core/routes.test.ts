import { describe, expect, it } from 'vitest'
import { DEFAULT_ROUTE, hrefFor, parseHash, ROUTES } from './routes.ts'

describe('parseHash', () => {
  it('reads the section from the hash', () => {
    expect(parseHash('#/search')).toBe('search')
    expect(parseHash('#/themes')).toBe('themes')
  })

  it('tolerates a missing slash, different case, and trailing parts', () => {
    expect(parseHash('#wordlists')).toBe('wordlists')
    expect(parseHash('#/Search')).toBe('search')
    expect(parseHash('#/search/A??LE')).toBe('search')
    expect(parseHash('#/search?q=apple')).toBe('search')
  })

  it('falls back to the default for an empty or unknown hash', () => {
    expect(parseHash('')).toBe(DEFAULT_ROUTE)
    expect(parseHash('#')).toBe(DEFAULT_ROUTE)
    expect(parseHash('#/nope')).toBe(DEFAULT_ROUTE)
  })

  it('round-trips every route through hrefFor', () => {
    for (const route of ROUTES) {
      expect(parseHash(hrefFor(route.id))).toBe(route.id)
    }
  })
})
