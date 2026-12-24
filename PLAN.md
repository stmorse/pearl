# pearl — plan

Working design spec, decision log, and cross-session notes. README.md is the
public face; CLAUDE.md holds the standing rules; this file holds everything
that is still moving.

Status: **M2 (search) done; next is M3 (editor), starting with the engine
spike** (2026-12-23).

---

## 1. Vision

An all-in-one crossword constructor's workbench that runs entirely in the
browser:

1. **Constructor tools** — pattern (regex) search over wordlists, clue search.
2. **Theme explorer** — find past puzzles by similar *revealer*, similar
   *mechanism*, or similar *subject matter*. Not a glorified regex.
3. **Wordlist curation** — review and edit scores, add words, with optional
   LLM assistance. The editing side of the constructor tools.
4. **Construction** — grid editor with autofill, with the tools above
   available in place (no tab-switching to XWord Info).

Developed and used locally first; deployed publicly on GitHub Pages later.

## 2. Principles

- **Client-first, static from day one.** Everything runs in the browser
  against prebuilt static files. There is one code path, not a server version
  to port later.
- **LLM at build time, not request time.** LLM work happens in an offline
  pipeline that emits static artifacts. Any runtime LLM feature is optional
  and degrades gracefully when no endpoint is configured.
- **Bring your own puzzles.** The site never hosts or auto-fetches puzzle
  content. It ships only derived data (section 4).
- **Core logic is framework-free.** React is the view layer only.
- **The fill engine sits behind a narrow interface** so it can be swapped.

## 3. Decisions

| Date | Decision |
|---|---|
| 2026-12-17 | Client-first static architecture; hosting target is GitHub Pages. |
| 2026-12-17 | Web stack: Vite + React + TypeScript. No Next.js, no Redux; one small state store. |
| 2026-12-17 | Fill engine: Rust compiled to WASM, running in a Web Worker. Start with the open-source `ingrid_core` (MIT) behind our own interface; a custom engine may replace it later. Fallback if the spike fails: a pure-TypeScript engine in a worker. |
| 2026-12-17 | Pipeline: Python via `uv` with a pinned 3.12+ (system Python is 3.9.6). |
| 2026-12-17 | Puzzle data is bring-your-own via a "puzzle pack". The public site ships derived data: theme cards and answer-usage statistics. |
| 2026-12-17 | No default remote puzzle source. Public repos (e.g. doshea/nyt_crosswords) are a *suggested* source the user downloads themselves and imports. |
| 2026-12-17 | Public repository. |
| 2026-12-17 | Grid editor is all-in-one in ambition: standard features are a committed, sequenced backlog, not "maybe". |
| 2026-12-22 | Data schema approved: one SQLite schema shared by the working database and the pack (`pipeline/src/pearl_pipeline/puzzles/schema.sql`). Clue texts and answers stored once each; plain grid string plus a sparse table for unusual cells. |
| 2026-12-22 | "Modern" usage counts from 1993-11-21 (start of the Shortz era), kept beside the all-time count. |
| 2026-12-23 | Clue search uses SQLite in the browser (`@sqlite.org/sqlite-wasm`, Apache-2.0, `opfs-sahpool` storage), not a custom index. Measured on the full pack first; see section 4. |
| 2026-12-23 | One Search page, Words and Clues, sharing an answer panel that becomes the slot inspector in M3. |
| 2026-12-23 | Pattern syntax: `?` (or `.`) one letter, `*` any run, `/…/` a regular expression. |
| 2026-12-23 | Each list's score stays in its own column until M4 settles one scale. Archive answers in no list are searchable, unscored. Entries with digits are left out. |
| 2026-12-23 | Only one tab can hold the pack: the newest tab takes it, and the older one offers to take it back. |
| 2026-12-23 | The app finds its data through `data/manifest.json`. The dev server makes one up from `data/`; builds contain no data until M6 decides what ships. |
| 2026-12-17 | MIT license for code (`LICENSE`). Data keeps its own terms. Consequence: no code may be copied from AGPL projects such as Crosshare. |

## 4. Data tiers

| Tier | What | Where it lives |
|---|---|---|
| Shipped | App, fill engine, redistributable wordlists, theme cards + vectors, answer-usage stats | Static site |
| Bring-your-own | Puzzle pack: grids and clue text | User's machine; loaded into browser storage |
| Personal | Wordlist overlay (your edits), your grids in progress | Browser storage, with import/export |

### What works without a puzzle pack

- Pattern search over wordlists, with usage stats (times used, first/last
  year, day-of-week spread).
- Theme explorer: search and browse theme cards.
- Wordlist curation.
- Grid editor, autofill, export.

### What needs a puzzle pack

- Clue search (clue text to answers; answer to every past clue).
- The past-clues panel when writing clues in the editor.
- Opening a full past puzzle (grid + clues) from a theme explorer result.
  Without a pack the result shows the theme card only.
- Per-use drill-down for an answer (every date, with its clue).
- Browsing real grids as layout templates.

### Puzzle pack mechanics

- `pearl pack build` writes `data/packs/nyt.pearlpack`: a single SQLite file,
  156 MB for the full archive, with a full-text index over clues. Measured
  natively: every clue for ERA 6 ms, a clue-word search 1 ms, one puzzle
  under 1 ms.
- Measured in the browser (Chromium 156, 2026-12-23; first run / repeat):
  every ERA clue 0.2-0.3 s / 4 ms; "greek letter" under 0.1 s / 1 ms; a very
  common word ("city") 0.7-1.1 s / 14 ms; "the", the worst case, about 1.5 s.
  Copying the pack into browser storage takes about 0.4 s from local disk and
  happens once per pack version. Not tested in Safari or Firefox.
- SQLite's storage layer deletes its files if it fails to start, unless
  `preserveOnInitFailure` is set. The pack worker sets it; keep it.
- For now building a pack needs the Python pipeline. Converting a raw archive
  in the browser would be a second implementation of the ingest; deferred to
  M6. The pack format is the contract either way.
- Local dev: the dev server serves the pack from `data/packs/` and the app
  loads it automatically.
- Public site: "Connect puzzle archive" takes a pack file, or a raw folder /
  zip in a known format. Read locally, nothing uploaded, persisted in browser
  storage (OPFS). Call `navigator.storage.persist()` so it is not evicted.
- Importers needed: our normalized NYT-API-shaped JSON; the doshea repo's
  native format. Later maybe `.puz` folders and `.xd`.

### Shipping derived data

CI cannot build derived data (it needs the archive and an LLM), so artifacts
are built locally and published. Proposed: versioned GitHub Release assets
that the deploy workflow pulls into the site, keeping git history lean.
Open question — see section 11.

## 5. The archive (facts as of 2026-12-17)

- `data/nyt_puzzles/YYYY-MM-DD.json`, 18,520 files, 396 MB, 1976-01-01 to
  present. Still growing daily, so ingest must be incremental.
- 14,488 puzzles came from doshea/nyt_crosswords (converted to the NYT API
  shape; they carry a `source` field), 4,032 from the NYT API.
- 1.56M clues, about 167K distinct answers.
- 94 missing days; 88 are Aug 10 – Nov 5, 1978 (newspaper strike — these
  puzzles do not exist).
- Theme-relevant signals: 2,646 titled puzzles (roughly the Sundays),
  945 with circled/shaded cells (cell `type` 2 or 3), 568 with rebus cells,
  7,711 clues with `relatives` (cross-references), 16K clues with
  `formatted` text, 1,628 cells with `moreAnswers`, 354 with notes.
- **Circles are under-recorded in older puzzles.** Only 14 puzzles before
  2000 have any, and shading appears only in puzzles from the NYT API. Theme
  detection cannot rely on either before about 2000.
- 1.56M clues reduce to 902K distinct clue texts.
- Known irregularities, all handled and listed in `data/build/anomalies.tsv`:
  175 cells without an answer (11 puzzles), 19 empty clues, 2 entries that
  bend, and numbering that does not match the grid in 5 puzzles (1979-10-06,
  1982-04-04, 1998-11-15, 2017-07-02, 2018-09-20).
- Clue `formatted` text is HTML (including `<img>` and `<span>`): the web app
  must sanitize it.
- Joint bylines are split into people only when each part is a full name.
  About 35 credits like "Fran and Lou Sabin" stay whole, and some appear in
  two spellings.
- `data/nyt_puzzles/TRACKER.md` tracks archive completeness (maintained
  outside this project).

Schema sketch: `body[0].cells[]` (`answer`, `label`, `type`, `clues`),
`body[0].clues[]` (`cells`, `direction`, `label`, `text[].plain`,
optional `relatives`), `body[0].dimensions`, plus `constructors`, `editor`,
`publicationDate`, optional `title`, `id`, `relatedContent`.

## 6. Architecture

```
pipeline/        Python (uv). Ingest, pack builder, usage stats,
                 theme pipeline, wordlist fetch/normalize.
engine/          Rust crate compiled to WASM. Wraps the fill engine
                 behind pearl's engine interface.
web/             Vite + React + TypeScript.
  src/core/      Framework-free TS: grid model, numbering, file formats,
                 search, data access, engine client.
  src/ui/        React views.
data/            Local only, gitignored.
  nyt_puzzles/   Raw archive.
  wordlists/     Fetched third-party lists.
  packs/         Built puzzle packs.
  build/         Working database, anomaly report, answer stats.
```

The generated WASM package lands in `web/src/core/engine/pkg/` (ignored)
rather than `engine/pkg/`, so the worker imports it by a plain relative path
with no bundler aliases.

An optional thin local server may exist for two things only: proxying Ollama
and writing files to disk. Nothing may depend on it.

### GitHub Pages constraints

- 100 MB per file, about 1 GB per site. Fine, since the pack is not hosted.
- No custom headers, so no `SharedArrayBuffer`: the engine is single-threaded
  per worker, and SQLite-in-WASM must use a storage backend that does not
  need it.
  Checked against the SQLite WASM docs (2026-12-17): the `opfs-sahpool`
  storage backend is the one meant for hosts that cannot set those headers.
  It runs in a worker, has an `importDb` call for loading an existing
  database file, and works in browsers released since March 2023 (Safari
  16.4+). Its limit: only one tab can have the database open at a time.
  The docs give no size ceiling, so a 100 MB+ pack still needs measuring.
- No server-side routing: use hash routes (`/#/grid`).
- No server: optional LLM features call the visitor's own endpoint from the
  browser (Ollama needs `OLLAMA_ORIGINS` set; unreliable in Safari).
- Site is served under `/pearl/`, so set the Vite `base`.

## 7. Feature design

### 7.1 Constructor tools

- **Pattern search:** regex and crossword-style patterns (`?A??E`) over all
  loaded wordlists, in a worker. Results show score, source list, and usage
  stats. Fast enough to run on every keystroke.
- **Clue search:** full-text over clues, and answer to clues. Needs a pack.
  SQLite-in-WASM with full-text search, in a worker (`web/src/core/pack/`).
- **Slot inspector:** the integration point with the editor. Selecting a slot
  runs the pattern search for its current letters and shows candidates, usage
  stats, and past clues in a side panel. This replaces the Crossfire +
  XWord Info round trip and is the main reason for the project to exist.

### 7.2 Theme explorer

The differentiator and the riskiest part. The archive has no theme labels;
everything is derived.

- **Theme card** per puzzle: themers, revealer and its clue, mechanism
  (controlled taxonomy + free-text description), subject matter, confidence.
  The shipped version omits clue text.
- **Three separate indexes**, one per search mode — revealer, mechanism,
  subject. A single blended embedding would conflate "puzzles about birds"
  with "puzzles that hide birds in phrases".
- **Letter-level detection in code, not in the LLM.** Hidden words, added or
  dropped letters, anagrams, repeated strings, circled-letter readouts are
  found programmatically and handed to the LLM as evidence.
- **Candidate extraction by heuristic:** long symmetric entries, starred or
  italic clues, cross-references, "hint to..." clue phrasing, circles,
  rebus cells, titles, notes.
- **Gold set first:** hand-label ~100 puzzles and measure before any full
  run. Human-written explanations (Wordplay, XWord Info) are a reference for
  labeling by hand, not something to scrape.
- **Scope:** start with the Shortz era (late 1993 on). Fri/Sat are themeless.
  Roughly 13K themed puzzles overall.
- **Query side:** "more like this puzzle" and tag filters need no model.
  Free-text queries need an embedding at query time: a small in-browser
  model, or the optional endpoint.
- **Fallback if local model quality disappoints:** a one-off batch run with a
  stronger hosted model. Price it then.

### 7.3 Wordlist curation

- **Layered model:** source lists are immutable and carry provenance and
  license. Your edits live in a personal overlay (score changes, additions,
  removals). The effective list is compiled from both. Upstream updates then
  merge cleanly, edits are a small diffable file, and lists with different
  licenses never get mixed irreversibly.
- **Score normalization:** source lists use different scales; map to one.
- **The archive is a scoring oracle:** usage count, recency, day of week.
- **LLM assistance, where it actually helps:** triage flags (partials,
  dated, obscure, offensive) and themed candidate generation verified
  against real sources. Not absolute 0–100 scores — those are poorly
  calibrated.
- **Review UI:** queue-based and keyboard-driven.

### 7.4 Grid editor

**MVP**

- 15×15 and 21×21, rotational symmetry, block placement, auto-numbering.
- Undo/redo.
- Grid stats: word count, block count, duplicates, unchecked squares,
  two-letter words.
- Slot inspector (7.1) with candidates ranked by fillability.
- Per-cell viability: highlight squares with few or no possible letters.
- Full-grid autofill, cancellable.
- Clue list with past-clues panel (when a pack is connected).
- Export `.puz` and `.ipuz`.

**Committed backlog** (order to be set)

- Other symmetries and arbitrary sizes.
- Circles, shading, rebus.
- Locked regions; compare multiple candidate fills.
- Import `.puz` / `.ipuz` / `.jpz`; export `.jpz` and submission PDF.
- Grid template library.
- Theme-entry placement helper.

**Autofill control** (motivating gap in Crossfire; tabled, but it shapes the
engine interface now)

- *Region fill:* "fill just this corner". Fill a chosen subset of slots;
  slots that cross the region boundary stay open but are scored by how many
  good completions remain, so the corner is chosen to keep its neighbours
  flexible.
- *Best effort with diagnosis:* when no full fill exists, return the best
  partial fill and mark the impossible squares.
- The cheap half of the second idea — squares with zero viable letters, found
  by constraint propagation with no search — is in the MVP as per-cell
  viability. The rest is likely where a custom engine earns its place.

### 7.5 Engine interface (sketch, to be refined in the spike)

```ts
interface FillEngine {
  loadWordlist(entries: { word: string; score: number }[]): Promise<void>;
  // Propagation only, no search. Cheap enough to run on every edit.
  analyze(grid: GridState): Promise<{
    slots: { id: SlotId; candidates: RankedWord[] }[];
    cells: { index: number; viableLetters: string }[];
  }>;
  // `slots` omitted means the whole grid; present means region fill.
  fill(grid: GridState, opts: {
    slots?: SlotId[];
    minScore?: number;
  }): AsyncIterable<FillResult>;
  cancel(): void;
}
```

## 8. Fill engine options surveyed (2026-12-17)

| Engine | Language | License | Notes |
|---|---|---|---|
| rf-/ingrid_core | Rust | MIT | Active. Dependencies already target WASM. First choice. |
| crosshare-org/crosshare | TypeScript | AGPL-3.0 | Autofill runs in a web worker (`app/lib/Autofiller.ts`). Reading for ideas is fine; copying code would make pearl AGPL. |
| viresh-ratnakar/exet | JavaScript | MIT | Full static web constructor. Active. |
| keiranking/Phil | JavaScript | Apache-2.0 | Older. |
| paulgb/crossword-composer | Rust | MIT | Unscored solver. |

## 9. Wordlist sources

| List | License | Status |
|---|---|---|
| Collaborative Word List (Crossword-Nexus) | MIT | Downloaded. Redistributable. |
| Chris Jones (christophsjones/crossword-wordlist) | None declared | Downloaded. Personal use only; do not ship. |
| Spread the Wordlist | Unverified | Check terms on the site before fetching or shipping. |
| Peter Broda | Unverified | Check terms on the site before fetching or shipping. |

Only lists with a redistributable license can be part of the public site;
the rest are local-only layers.

### Downloaded 2026-12-17

Each list sits in its own folder under `data/wordlists/` (gitignored).

| | Collaborative Word List | Chris Jones |
|---|---|---|
| Path | `collaborative-word-list/xwordlist.dict` | `christophsjones/crossword_wordlist.txt` |
| Source commit | `b51b2ad` (2024-01-07) | `55e276e` (2020-01-10) |
| Entries | 567,657 | 175,873 |
| Format | `WORD;score`, UTF-8, LF | `word;score`, UTF-8, CRLF |
| Case / spacing | Uppercase, no spaces | Mixed case, keeps spaces and punctuation |
| Score scale | 0–100 | 2–50 |
| Lengths | up to 64; 57K entries over 15 letters | up to 45 |

Things the normalizer must handle:

- **The lists are not independent.** 172,004 of the Jones list's 173,799
  distinct entries are already in the Collaborative list; only 1,795 are
  unique to Jones. Its value is a second opinion on scores, and its original
  spacing and capitalization (useful for display and for enumerations).
- **Different score scales.** Jones tops out at 50, with 23K entries sitting
  exactly at 50 (looks like a default for unreviewed entries). The
  Collaborative list clusters at 20, 30, 45, 50, 90. Map both to one scale
  by meaning, not by linear stretch.
- **Non-letter entries.** 992 Collaborative entries contain digits or other
  non-letters (e.g. `03BONNIEANDCLYDE`, `0TH`). Decide whether to keep them.
- **Duplicates after normalizing** to letters only: 692 in the Collaborative
  list, 2,074 in Jones (same letters, different spacing or case).
- Fetching is scripted: `uv run pearl wordlists fetch` reads
  `pipeline/src/pearl_pipeline/wordlists/sources.toml`, where each source is
  pinned to a full commit sha and a sha256. A `SOURCE.json` next to each file
  records provenance and license.

## 10. Milestones

- **M0 Scaffold** — repo layout, toolchains, wordlist fetch script.
  **Done 2026-12-17.** The app shell loads the WASM engine in a worker and
  shows its version; verified in dev mode and as a production build served
  from a `/pearl/` sub-path (as GitHub Pages will serve it).
- **M1 Data** — incremental ingest to normalized SQLite; pack builder;
  usage-stats export. **Done 2026-12-22.** Full build about 25 s, daily
  update well under a second. 400 random puzzles checked against their raw
  files with no differences.
- **M2 Search** — pattern search with usage stats; clue search against a pack.
  **Done 2026-12-23.** Counts checked against independent queries of the raw
  data with no differences; works as a production build with plain static
  files under `/pearl/`.
- **M3 Editor** — engine spike (ingrid_core in WASM), then the editor MVP
  with the slot inspector.
- **M4 Curation** — overlay model and review UI.
- **M5 Theme explorer UI.**
- **M6 Public deploy** on GitHub Pages, with the connect-a-pack flow.
- **Track T (parallel, from M1)** — theme pipeline: taxonomy, gold set,
  detectors, LLM run, vectors.

## 11. Open questions

- Copyright line in `LICENSE` currently reads "pearl contributors"; replace
  with the owner's name if preferred.
- How derived data is published (release assets vs. committed vs. a separate
  data repo).
- Whether personal wordlist overlays should be committable to the repo or
  stay in browser storage / local files only.
- Whether grid block patterns count as shippable derived data (they would
  enable a template library without a pack).
- Embedding model: none is installed on the Ollama server. Pick one and pull
  it, and pick the matching in-browser model for free-text queries.
- `npm audit` reports one high-severity advisory in `tar`, pulled in only by
  the `wasm-pack` npm wrapper (it unpacks wasm-pack's own release binary at
  install time; nothing ships to the site). Forcing the patched `tar` 8
  breaks that installer (tried 2026-12-17). Options: wait for a wasm-pack
  update, or drop the npm wrapper and require `cargo install wasm-pack`.
- No CI yet. A test workflow and the Pages deploy workflow come with M6, or
  earlier if wanted.

## 12. Environment notes

- Ollama is tunneled to **`localhost:11435`** (not the default 11434).
  Models present on 2026-12-17: `llama3.3` (70B), `llama3.1:70b`,
  `llama3:70b`, `deepseek-r1:70b`, `qwen3:8b`, `llama3.1` (8B), `llama3:8b`,
  `llama3.2` (3B), plus small ones. No embedding model.
- Node 24, npm, cargo, uv, sqlite3 are installed. No pnpm or bun.
  System Python is 3.9.6 — always go through `uv` (pinned to 3.12 in
  `pipeline/.python-version`).
- Rust 1.92 with the `wasm32-unknown-unknown` target added. wasm-pack is a
  dev dependency of `web/`, not a global install.
- Versions the scaffold landed on: Vite 8, TypeScript 7, React 19, Vitest 5,
  oxlint, wasm-bindgen 0.2.130.
- The owner runs all git commands.

## 13. Session log

**2026-12-17** — Surveyed the archive, Ollama server, and toolchain. Settled
architecture and data policy through discussion (section 3). Wrote README,
CLAUDE.md, PLAN.md, .gitignore. Confirmed MIT and added `LICENSE`.
Downloaded and profiled two wordlists (section 9). Built the M0 scaffold:
`pipeline/` (wordlist fetch command, 9 tests), `engine/` (Rust crate
exposing `version()`, 1 test), `web/` (app shell, hash routing, engine
worker and client, 12 tests). Next: M1 — design the normalized schema and
incremental ingest; verify terms for Spread the Wordlist and Peter Broda's
list.

**2026-12-22** — M1. Wrote `pipeline/src/pearl_pipeline/puzzles/` (parser,
incremental ingest, pack builder, stats export; 44 new tests, all on synthetic
puzzles). `answer-stats.tsv` holds 165,754 answers, 8.3 MB (2.3 MB gzipped).
Next: M2 — pattern search over wordlists with usage stats, then clue search
against the pack, starting with whether a 156 MB pack loads and queries well
through SQLite-in-WASM with `opfs-sahpool`. No Ollama server was tunneled on
this date; the owner can start one when Track T needs it.

**2026-12-23** — M2. Measured the pack in a browser, settled the design, then
built the Search page: `web/src/core/words/` (patterns, list parsing, index),
`web/src/core/pack/` (SQLite worker, queries, tab handover),
`web/src/core/worker/` (typed worker calls, now shared with the engine),
`web/dev-data.ts` (serves `data/` in development), `web/src/ui/search/`.
51 web tests. A regular expression that runs over 4 seconds is stopped by
restarting its worker. Known gaps: Safari and Firefox untested; clue
formatting (italics and the like) is shown as plain text; the weekday column
cannot be sorted. Next: M3 — the `ingrid_core` spike, then the editor.
