import { hrefFor, routeById, ROUTES } from '../core/routes.ts'
import type { EngineStatus } from '../core/grid/assistant.ts'
import { assistant } from '../core/grid/service.ts'
import { formatCount } from './format.ts'
import { GridPage } from './grid/GridPage.tsx'
import { SearchPage } from './search/SearchPage.tsx'
import { useHashRoute } from './useHashRoute.ts'
import { useStore } from './useStore.ts'

export function App() {
  const current = useHashRoute()
  const { engine } = useStore(assistant.state)
  const route = routeById(current)

  return (
    <div className="app">
      <header className="topbar">
        <a className="wordmark" href={hrefFor('grid')}>
          pearl
        </a>
        <nav aria-label="Sections">
          {ROUTES.map((item) => (
            <a
              key={item.id}
              href={hrefFor(item.id)}
              aria-current={item.id === current ? 'page' : undefined}
            >
              {item.label}
            </a>
          ))}
        </nav>
      </header>

      <main>
        {current === 'grid' ? (
          <GridPage />
        ) : current === 'search' ? (
          <SearchPage />
        ) : (
          <section className="placeholder">
            <h1>{route.label}</h1>
            <p>{route.summary}</p>
            <p className="muted">Not built yet — planned for milestone {route.milestone}.</p>
          </section>
        )}
      </main>

      <footer className="statusbar">
        <EngineIndicator status={engine} />
      </footer>
    </div>
  )
}

function EngineIndicator({ status }: { status: EngineStatus }) {
  return (
    <span className="engine" data-state={status.state} role="status">
      <span className="dot" aria-hidden="true" />
      {describe(status)}
    </span>
  )
}

function describe(status: EngineStatus): string {
  switch (status.state) {
    case 'idle':
      return 'Fill engine starts with the Grid page'
    case 'loading':
      return 'Loading fill engine…'
    case 'ready':
      return `Fill engine ready: ${formatCount(status.words)} words from the ${status.list}`
    case 'absent':
      return 'No wordlist here, so there is no autofill'
    case 'failed':
      return `Fill engine stopped working: ${status.reason}`
  }
}
