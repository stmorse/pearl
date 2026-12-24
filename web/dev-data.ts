import { createReadStream, existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import type { Connect, Plugin } from 'vite'

/**
 * Serves the project's local data/ folder to the app while developing.
 *
 * `npm run dev` and `npm run preview` answer data/manifest.json with whatever
 * is present, plus the files it names and nothing else. None of it is copied
 * into a build: the puzzle pack must never be published, and only some of the
 * wordlists may be.
 */
export function localData(root: string): Plugin {
  const handler = serve(root)
  return {
    name: 'pearl-local-data',
    configureServer: (server) => void server.middlewares.use(handler),
    configurePreviewServer: (server) => void server.middlewares.use(handler),
  }
}

interface ListRecord {
  id: string
  name: string
  license: string
  redistributable: boolean
  file: string
}

/** The manifest, and where each address in it lives on disk. Read afresh each time. */
export function survey(root: string): { manifest: object; files: Map<string, string> } {
  const files = new Map<string, string>()
  const offer = (address: string, path: string) => {
    if (!existsSync(path)) return null
    files.set(address, path)
    return address
  }

  const folder = join(root, 'wordlists')
  const records = (existsSync(folder) ? readdirSync(folder) : [])
    .map((name) => join(folder, name, 'SOURCE.json'))
    .filter((path) => existsSync(path))
    .map((path) => ({ path, record: JSON.parse(readFileSync(path, 'utf8')) as ListRecord }))
    // Lists that can ship come first, so the default sort is the same everywhere.
    .sort((a, b) => Number(b.record.redistributable) - Number(a.record.redistributable) || a.record.id.localeCompare(b.record.id))

  const wordlists = records.flatMap(({ path, record: { id, name, license, file } }) => {
    const url = offer(`wordlists/${id}`, join(path, '..', file))
    return url ? [{ id, name, license, url }] : []
  })
  const statsUrl = offer('answer-stats.tsv', join(root, 'build', 'answer-stats.tsv'))
  const packPath = join(root, 'packs', 'nyt.pearlpack')
  const packUrl = offer('puzzles.pearlpack', packPath)
  let pack = null
  if (packUrl) {
    const { size, mtimeMs } = statSync(packPath)
    pack = { url: packUrl, version: `${size}-${Math.floor(mtimeMs)}` }
  }
  return { manifest: { wordlists, statsUrl, pack }, files }
}

function serve(root: string): Connect.NextHandleFunction {
  return (request: IncomingMessage, response: ServerResponse, next) => {
    const path = new URL(request.url ?? '/', 'http://localhost').pathname
    if (!path.startsWith('/data/')) return next()
    const address = path.slice('/data/'.length)
    const { manifest, files } = survey(root)
    response.setHeader('Cache-Control', 'no-store')
    if (address === 'manifest.json') {
      response.setHeader('Content-Type', 'application/json')
      response.end(JSON.stringify(manifest))
      return
    }
    const file = files.get(address)
    if (!file) {
      response.statusCode = 404
      response.end()
      return
    }
    response.setHeader('Content-Type', address.endsWith('.pearlpack') ? 'application/octet-stream' : 'text/plain; charset=utf-8')
    response.setHeader('Content-Length', statSync(file).size)
    createReadStream(file).pipe(response)
  }
}
