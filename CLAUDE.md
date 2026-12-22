# pearl

A crossword constructor's workbench that runs entirely in the browser:
pattern and clue search, a theme explorer, wordlist curation, and a grid
editor with autofill. Developed locally, to be deployed on GitHub Pages.

**Read PLAN.md before starting work.** It holds the design spec, the decision
log, open questions, and the session log. This file holds only standing rules.

## Rules that do not bend

- **Client-first and static.** Every feature must work as static files on
  GitHub Pages. Do not add a feature that requires a server. An optional
  local server may proxy Ollama or write files to disk; nothing may depend
  on it.
- **LLM at build time.** LLM work belongs in the offline pipeline, emitting
  static artifacts. Runtime LLM features must be optional and degrade
  cleanly when no endpoint is configured.
- **Never commit puzzle data.** `data/nyt_puzzles/` and anything containing
  clue text or grids stays out of git, including history, fixtures, tests,
  and docs. Use synthetic puzzles for tests.
- **Shipped derived data contains no clue text and no grids.**
- **Wordlists keep their provenance.** Source lists are immutable layers with
  a recorded license; user edits go in an overlay. Never merge lists
  destructively. Only redistributable lists may ship.
- **Core logic is framework-free TypeScript** (`web/src/core/`). React
  components do not contain grid, search, or file-format logic.
- **The fill engine is reached only through the engine interface**, so it can
  be replaced.

## Layout

```
pipeline/                 Python via uv. CLI is `pearl`.
  src/pearl_pipeline/     cli.py, paths.py
    wordlists/            sources.toml, fetch.py
    puzzles/              schema.sql (the pack format), schema_build.sql,
                          editors.toml, parse.py, db.py, ingest.py, export.py
  tests/                  synthetic.py builds made-up puzzles for tests
engine/                   Rust crate `pearl_engine`, compiled to WASM
web/                      Vite + React + TypeScript
  src/core/               Framework-free logic. No React imports here.
    engine/               protocol.ts (the engine interface), client.ts,
                          dispatch.ts, worker.ts, pkg/ (generated, ignored)
    routes.ts             Sections and hash routing
  src/ui/                 React views and hooks
data/                     Local only, gitignored
```

## Commands

Pipeline (run from `pipeline/`):

```
uv sync                          # install
uv run pytest                    # tests
uv run ruff check . && uv run ruff format --check .
uv run pearl wordlists list      # show sources and whether each is present
uv run pearl wordlists fetch     # download any that are missing
uv run pearl archive ingest      # load new/changed puzzles (full build ~25 s)
uv run pearl archive status
uv run pearl pack build          # data/packs/nyt.pearlpack (local only)
uv run pearl stats export        # data/build/answer-stats.tsv (shippable)
```

Bump `PARSER_VERSION` in `puzzles/db.py` when `parse.py` output changes (files
are then re-read), and `SCHEMA_VERSION` when `schema.sql` changes (the database
must then be deleted and rebuilt).

Engine (run from `engine/`):

```
cargo test                       # native unit tests
```

Web (run from `web/`):

```
npm install
npm run dev                      # builds the engine (debug), then starts Vite on :5173
npm run build                    # engine (release) + typecheck + bundle into dist/
npm test                         # vitest
npm run typecheck
npm run lint                     # oxlint
npm run engine                   # rebuild the WASM engine only (release)
```

A Rust change needs `npm run engine:dev` (or restarting `npm run dev`) before
the page sees it. The dev server is also registered in `.claude/launch.json`
as `web`.

Toolchain versions are newer than you may expect: Vite 8, TypeScript 7,
React 19, Vitest 5, oxlint (not ESLint), Rust edition 2024, wasm-pack 0.15.
Check current docs rather than assuming older behavior. `tsconfig` sets
`erasableSyntaxOnly`, so no enums or constructor parameter properties.

## Environment

- Ollama is at **`http://localhost:11435`** — port 11435, not the default
  11434. It is not always running; ask the owner to start it when needed.
- Python: always through `uv` (system Python is 3.9.6, too old).
- Node 24 with npm. Rust via cargo.
- To query puzzles use `data/build/pearl.sqlite`, not the raw JSON: a
  single-process scan of the raw archive takes about two minutes.

## Working conventions

- Settle design questions in discussion before writing code or files; the
  owner prefers to probe a proposal first.
- The owner runs all git commands. Do not commit, branch, or push; when work
  reaches a commit point, give the commands and what to check first.
- New third-party wordlists go in `sources.toml`, pinned to a full commit
  sha and a sha256, with the license recorded.
- Explain newer web tooling (WASM, workers, bundlers) plainly when it comes
  up.
- Record decisions in PLAN.md section 3 with a date, and add a short entry to
  the session log at the end of a working session.
- Verify licenses before adding any third-party code or data, and record
  them in PLAN.md.
