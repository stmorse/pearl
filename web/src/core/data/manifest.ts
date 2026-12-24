// What data this copy of the site has to offer.
//
// The app asks for `data/manifest.json` next to index.html and loads whatever
// it lists. During development the file is made up on the fly from the
// project's data/ folder (see dev-data.ts); a deployed site ships a real one.

export interface WordlistSource {
  id: string
  name: string
  license: string
  url: string
}

export interface PackSource {
  url: string
  /** Changes whenever the pack file does, so a stored copy can be recognized as stale. */
  version: string
}

export interface Manifest {
  wordlists: WordlistSource[]
  /** Answer usage counts (`pearl stats export`), or null if there are none. */
  statsUrl: string | null
  pack: PackSource | null
}

const EMPTY: Manifest = { wordlists: [], statsUrl: null, pack: null }

/** Read the manifest, with every address made absolute so workers can use it. */
export async function loadManifest(base: string, get: typeof fetch = fetch): Promise<Manifest> {
  const url = new URL('data/manifest.json', base)
  const response = await get(url)
  // A dev server may answer a missing file with index.html and status 200.
  if (response.status === 404 || !response.headers.get('content-type')?.includes('json')) return EMPTY
  if (!response.ok) throw new Error(`could not read the data manifest (HTTP ${response.status})`)

  const raw = (await response.json()) as Manifest
  const absolute = (path: string) => new URL(path, url).href
  return {
    wordlists: raw.wordlists.map((list) => ({ ...list, url: absolute(list.url) })),
    statsUrl: raw.statsUrl === null ? null : absolute(raw.statsUrl),
    pack: raw.pack && { ...raw.pack, url: absolute(raw.pack.url) },
  }
}

let shared: Promise<Manifest> | null = null

/** The manifest for this page, read once. A failed read is tried again next time. */
export function siteManifest(): Promise<Manifest> {
  shared ??= loadManifest(document.baseURI.split('#')[0]).catch((error) => {
    shared = null
    throw error
  })
  return shared
}
