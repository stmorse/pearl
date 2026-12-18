// The app's sections and how they map to the URL hash.
//
// Routing lives in the hash (`/#/grid`) because the site is served as static
// files: GitHub Pages has no server-side routing to send `/grid` to index.html.

export const ROUTES = [
  {
    id: 'grid',
    label: 'Grid',
    summary: 'Build and fill a grid, with word and clue lookups for the slot you are working on.',
    milestone: 'M3',
  },
  {
    id: 'search',
    label: 'Search',
    summary: 'Find words by pattern across your wordlists, and search past clues.',
    milestone: 'M2',
  },
  {
    id: 'themes',
    label: 'Themes',
    summary: 'Find past puzzles by similar revealer, mechanism, or subject matter.',
    milestone: 'M5',
  },
  {
    id: 'wordlists',
    label: 'Wordlists',
    summary: 'Review and adjust scores, add entries, and manage your personal overlay.',
    milestone: 'M4',
  },
] as const

export type Route = (typeof ROUTES)[number]
export type RouteId = Route['id']

export const DEFAULT_ROUTE: RouteId = 'grid'

/** The route a URL hash points at. Anything unrecognized falls back to the default. */
export function parseHash(hash: string): RouteId {
  const first = hash.replace(/^#\/?/, '').split(/[/?]/)[0].toLowerCase()
  const match = ROUTES.find((route) => route.id === first)
  return match ? match.id : DEFAULT_ROUTE
}

export function hrefFor(id: RouteId): string {
  return `#/${id}`
}

export function routeById(id: RouteId): Route {
  return ROUTES.find((route) => route.id === id)!
}
