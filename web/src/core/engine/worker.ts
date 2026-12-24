/// <reference lib="webworker" />

// The engine worker: a background thread that loads the WASM engine and
// answers requests from the page, so heavy computation never blocks the UI.
//
// `./pkg/` is generated from the Rust crate in /engine by `npm run engine`.

import { dispatch } from '../worker/dispatch.ts'
import init, { version } from './pkg/pearl_engine.js'
import type { EngineImpl, EngineRequest } from './protocol.ts'

const engine: Promise<EngineImpl> = init().then(() => ({
  version: () => version(),
}))

self.addEventListener('message', (event: MessageEvent<EngineRequest>) => {
  void dispatch(event.data, engine).then((response) => self.postMessage(response))
})
