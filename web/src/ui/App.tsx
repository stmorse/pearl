import { hrefFor, routeById, ROUTES } from '../core/routes.ts'
import { type EngineStatus, useEngineStatus } from './useEngineStatus.ts'
import { SearchPage } from './search/SearchPage.tsx'
import { useHashRoute } from './useHashRoute.ts'

export function App() {
  const current = useHashRoute()
  const engine = useEngineStatus()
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
        {current === 'search' ? (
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
  const text =
    status.state === 'ready'
      ? `Fill engine ${status.version} ready`
      : status.state === 'failed'
        ? `Fill engine failed to load: ${status.reason}`
        : 'Loading fill engine…'
  return (
    <span className="engine" data-state={status.state} role="status">
      <span className="dot" aria-hidden="true" />
      {text}
    </span>
  )
}
