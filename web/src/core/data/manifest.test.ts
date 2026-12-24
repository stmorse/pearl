import { describe, expect, it } from 'vitest'
import { loadManifest } from './manifest.ts'

const answer = (body: string, init: ResponseInit) => (async () => new Response(body, init)) as typeof fetch

describe('loadManifest', () => {
  it('resolves addresses against the manifest, under any sub-path', async () => {
    const raw = {
      wordlists: [{ id: 'a', name: 'A', license: 'MIT', url: 'wordlists/a' }],
      statsUrl: 'answer-stats.tsv',
      pack: { url: 'p.pearlpack', version: '1' },
    }
    const get = answer(JSON.stringify(raw), { headers: { 'content-type': 'application/json' } })
    const manifest = await loadManifest('https://example.test/pearl/', get)
    expect(manifest.wordlists[0].url).toBe('https://example.test/pearl/data/wordlists/a')
    expect(manifest.statsUrl).toBe('https://example.test/pearl/data/answer-stats.tsv')
    expect(manifest.pack).toEqual({ url: 'https://example.test/pearl/data/p.pearlpack', version: '1' })
  })

  it('treats a missing manifest as a site with no data', async () => {
    const empty = { wordlists: [], statsUrl: null, pack: null }
    expect(await loadManifest('https://example.test/', answer('', { status: 404 }))).toEqual(empty)
    const page = answer('<!doctype html>', { headers: { 'content-type': 'text/html' } })
    expect(await loadManifest('https://example.test/', page)).toEqual(empty)
  })

  it('reports a server failure', async () => {
    const get = answer('{}', { status: 500, headers: { 'content-type': 'application/json' } })
    await expect(loadManifest('https://example.test/', get)).rejects.toThrow('HTTP 500')
  })
})
