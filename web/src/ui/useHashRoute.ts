import { useSyncExternalStore } from 'react'
import { parseHash, type RouteId } from '../core/routes.ts'

function subscribe(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

/** The current section, kept in step with the URL hash. */
export function useHashRoute(): RouteId {
  return useSyncExternalStore(subscribe, () => parseHash(window.location.hash))
}
