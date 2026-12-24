/// <reference lib="webworker" />

// The engine worker: a background thread that loads the WASM engine and
// answers requests from the page, so heavy computation never blocks the UI.
//
// `./pkg/` is generated from the Rust crate in /engine by `npm run engine`.

import { dispatch } from '../worker/dispatch.ts'
import init, { Engine } from './pkg/pearl_engine.js'
import type { EngineImpl, EngineRequest } from './protocol.ts'
import { engineWordlist, readAnalysis, readFill } from './wire.ts'

const wasm = init()
let engine: Engine | null = null

function loaded(): Engine {
  if (!engine) throw new Error('the wordlist is not loaded yet')
  return engine
}

const impl: EngineImpl = {
  async load({ list }) {
    const [response] = await Promise.all([fetch(list), wasm])
    if (!response.ok) throw new Error(`could not load the wordlist (HTTP ${response.status})`)
    engine = new Engine(engineWordlist(await response.text()))
    return engine.wordCount()
  },
  analyze: ({ width, cells, minScore }) => readAnalysis(loaded().analyze(width, cells, minScore)),
  fill: ({ width, cells, area, minScore, seed, limitMs }) =>
    readFill(loaded().fill(width, cells, area, minScore, seed, limitMs)),
}

self.addEventListener('message', (event: MessageEvent<EngineRequest>) => {
  void dispatch(event.data, impl).then((response) => self.postMessage(response))
})
