// The message protocol between the page and the engine worker.
//
// This file is the engine interface as the rest of the app sees it. Adding an
// engine capability means adding a method here, implementing it in the worker,
// and exposing it on EngineClient. Nothing else in the app touches WASM.

/** Every call the engine supports: its parameters and what it returns. */
export interface EngineMethods {
  /** The engine's version string. */
  version: { params: undefined; result: string }
}

export type EngineMethod = keyof EngineMethods

export type EngineRequest = {
  [M in EngineMethod]: { id: number; method: M; params: EngineMethods[M]['params'] }
}[EngineMethod]

export type EngineResponse =
  | { id: number; ok: true; result: unknown }
  | { id: number; ok: false; error: string }

/** The engine's functions, as the worker calls them once WASM is loaded. */
export type EngineImpl = {
  [M in EngineMethod]: (params: EngineMethods[M]['params']) => EngineMethods[M]['result']
}
