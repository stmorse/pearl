// Message format shared by every background worker in the app.
//
// A worker describes what it can do as an interface of methods, e.g.
//   interface EngineMethods { version: { params: undefined; result: string } }
// and gets a typed client and dispatcher from that description.

export type MethodMap<M> = { [K in keyof M]: { params: unknown; result: unknown } }

export type Request<M extends MethodMap<M>> = {
  [K in keyof M]: { id: number; method: K; params: M[K]['params'] }
}[keyof M]

export type Response =
  | { id: number; ok: true; result: unknown }
  | { id: number; ok: false; error: string }

/** Something the worker reports without being asked, such as progress. */
export type Notice<E> = { event: E }

/** The functions behind a worker's methods. */
export type Impl<M extends MethodMap<M>> = {
  [K in keyof M]: (params: M[K]['params']) => M[K]['result'] | Promise<M[K]['result']>
}
