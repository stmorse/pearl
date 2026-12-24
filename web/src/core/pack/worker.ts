/// <reference lib="webworker" />

// The pack worker: keeps the puzzle pack in the browser's private storage and
// queries it with SQLite. Storage access of this kind only exists in workers.

import sqlite3InitModule, { type OpfsSAHPoolDatabase, type SAHPoolUtil } from '@sqlite.org/sqlite-wasm'
import type { PackSource } from '../data/manifest.ts'
import { dispatch } from '../worker/dispatch.ts'
import type { Impl, Request } from '../worker/protocol.ts'
import type { PackMethods, PackNotice } from './protocol.ts'
import { answerHistory, readInfo, searchClues } from './queries.ts'
import { Superseded, TabTurn } from './turn.ts'

const TURN_TIMEOUT_MS = 20_000
/** Enough to keep a broad clue search in memory once it has been run. */
const CACHE_KIB = 64 * 1024

let pool: SAHPoolUtil | null = null
let db: OpfsSAHPoolDatabase | null = null
let opening: Promise<void> | null = null

// Without `preserveOnInitFailure` SQLite deletes the stored pack when it can't
// open its storage. The package's types don't list these two options yet.
const STORAGE = { name: 'pearl-pack', preserveOnInitFailure: true, forceReinitIfPreviouslyFailed: true }

const report = (event: PackNotice) => self.postMessage({ event })

const turn = new TabTurn('pearl-pack', async () => {
  await opening
  close()
  report({ state: 'elsewhere' })
})

function close(): void {
  db?.close()
  db = null
  pool?.pauseVfs()
}

/** Attach to the browser's storage. */
async function openPool(): Promise<SAHPoolUtil> {
  if (pool) return pool.unpauseVfs()
  const sqlite3 = await sqlite3InitModule()
  // After a reload the previous page's files can take a moment to be freed.
  for (let attempt = 1; ; attempt++) {
    try {
      return await sqlite3.installOpfsSAHPoolVfs(STORAGE)
    } catch (error) {
      if (attempt === 5) throw error
      await new Promise((resolve) => setTimeout(resolve, 200))
    }
  }
}

/** Copy the pack into browser storage. If this is interrupted, SQLite discards the partial copy. */
async function store(storage: SAHPoolUtil, name: string, url: string): Promise<void> {
  const response = await fetch(url, { cache: 'no-store' })
  if (!response.ok || !response.body) throw new Error(`could not read the puzzle pack (HTTP ${response.status})`)
  const size = Number(response.headers.get('content-length'))
  const reader = response.body.getReader()
  let received = 0
  let reported = 0
  await storage.importDb(name, async () => {
    const { done, value } = await reader.read()
    if (done) {
      if (size > 0 && received !== size) throw new Error('the puzzle pack was cut short while loading')
      return undefined
    }
    received += value.byteLength
    if (size > 0 && received - reported > size / 50) {
      reported = received
      report({ state: 'connecting', loaded: received / size })
    }
    return value
  })
}

async function open({ url, version }: PackSource): Promise<void> {
  try {
    pool = await openPool()
    const name = `/${version}.pearlpack`
    if (!pool.getFileNames().includes(name)) {
      report({ state: 'connecting', loaded: 0 })
      await store(pool, name, url)
    }
    for (const other of pool.getFileNames()) if (other !== name) pool.unlink(other)

    // The constructor also takes open flags, which its type leaves out.
    const PoolDb = pool.OpfsSAHPoolDb as unknown as new (name: string, flags: string) => OpfsSAHPoolDatabase
    db = new PoolDb(name, 'r')
    db.exec(`PRAGMA cache_size = -${CACHE_KIB}; PRAGMA temp_store = MEMORY`)
    report({ state: 'ready', info: readInfo(db) })
  } catch (error) {
    close()
    turn.release()
    report({ state: 'failed', reason: error instanceof Error ? error.message : String(error) })
  }
}

async function connect(source: PackSource): Promise<void> {
  if (db) return
  report({ state: 'connecting', loaded: null })
  try {
    await turn.acquire(TURN_TIMEOUT_MS)
  } catch (error) {
    if (error instanceof Superseded) report({ state: 'elsewhere' })
    else report({ state: 'failed', reason: error instanceof Error ? error.message : String(error) })
    return
  }
  opening = open(source)
  await opening
  opening = null
}

function connected(): OpfsSAHPoolDatabase {
  if (!db) throw new Error('the puzzle pack is not open in this tab')
  return db
}

const impl: Impl<PackMethods> = {
  connect,
  searchClues: (query) => searchClues(connected(), query),
  history: (answer) => answerHistory(connected(), answer),
}

self.addEventListener('message', (event: MessageEvent<Request<PackMethods>>) => {
  void dispatch<PackMethods>(event.data, impl).then((response) => self.postMessage(response))
})
