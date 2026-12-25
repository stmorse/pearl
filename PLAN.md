# pearl — plan

Working design spec, decision log, and cross-session notes. README.md is the
public face; CLAUDE.md holds the standing rules; this file holds everything
that is still moving.

Status: **M3 (editor) done: grid editing, autofill, clues, import and export.
Next is M4, wordlist curation; its design is under discussion** (2026-12-24).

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
| 2026-12-24 | The fill engine is a patched copy of ingrid_core 2.0.0 in `engine/vendor/`; its changes are listed in `PEARL.md` there. |
| 2026-12-24 | When a grid will not fill at the chosen minimum score, autofill stops, says so, and offers a lower limit. It never lowers it silently. |
| 2026-12-24 | Region fill is part of M3, not the backlog. It checks that the rest can still be filled, and tries again if not. |
| 2026-12-24 | Autofill shows a preview: Accept, Try another, Discard. It never changes letters you entered. |
| 2026-12-24 | Puzzles in progress are kept in the browser's `localStorage`, saved on every edit. |
| 2026-12-24 | Until M4 settles one score scale, the engine uses one list: the first in the manifest (the Collaborative Word List). |
| 2026-12-24 | One engine worker, not two. Selecting entries works during a fill because each analysis already covers every slot; editing the grid stops the fill. |
| 2026-12-24 | Clues are stored by answer, not by number: numbers shift when blocks move, and a word that returns gets its clue back. An answer appearing twice in a grid shares one clue. |
| 2026-12-24 | `.puz` export needs a finished grid; `.ipuz` takes an unfinished one. Missing clues never block an export, but are counted in its message. |
| 2026-12-24 | Importing always makes a new puzzle, never replaces one. What pearl cannot hold (rebus letters after the first, circles, notes) is left out and named in the message. Bars and locked solutions are refused. |
| 2026-12-24 | Spread the Wordlist waits for M4. |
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
- Import `.jpz` (`.puz` and `.ipuz` done 2026-12-24); export `.jpz` and submission PDF.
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

### 7.5 Engine interface

`web/src/core/engine/client.ts` (`FillEngine`) and `protocol.ts` define it;
`engine/src/filler.rs` implements it. Four calls: `load` a wordlist, `analyze`
a grid, `fill` a grid or an area, `dispose` (the only way to interrupt).

- **Analyze** cuts every slot down to words that agree with something in each
  slot it crosses, with no search. A slot with nothing left is marked dead and
  then ignored, so one bad spot does not condemn the whole grid. It returns a
  count and the best 100 words for every slot, and how many letters are still
  possible in each square.
- **Fill** for an area takes the slots whose empty squares all lie inside it.
  Dead slots elsewhere are left out of the search. It then spends up to 2 s
  checking that the rest can still be filled, trying up to 6 fills.

## 8. Fill engine options surveyed (2026-12-17)

| Engine | Language | License | Notes |
|---|---|---|---|
| rf-/ingrid_core | Rust | MIT | Active. Dependencies already target WASM. First choice. |
| crosshare-org/crosshare | TypeScript | AGPL-3.0 | Autofill runs in a web worker (`app/lib/Autofiller.ts`). Reading for ideas is fine; copying code would make pearl AGPL. |
| viresh-ratnakar/exet | JavaScript | MIT | Full static web constructor. Active. |
| keiranking/Phil | JavaScript | Apache-2.0 | Older. |
| paulgb/crossword-composer | Rust | MIT | Unscored solver. |

### Spike results: ingrid_core 2.0.0 in WASM (2026-12-24)

Run in scratch space, not in the repo. **It passes**, but not unmodified:

- It does not compile for the browser until `getrandom`'s `wasm_js` feature is
  switched on, and then `find_fill` crashes on its first call because it reads
  `std::time::Instant`, which browser WASM lacks. Its random seed is also
  fixed, so it returns the same fill every time. All are few-line changes in
  `backtracking_search.rs`, but they need our own copy of the crate.
- **Region fill is a small change** to the same file: only search slots inside
  the region, and return only those.
- It cannot be interrupted without shared memory, which GitHub Pages rules
  out. Cancelling means ending the worker; a fresh one is ready in about 0.6 s.

Test set: 84 block patterns from the archive since 2015 (12 per weekday),
Collaborative Word List, minimum score 50, 30 s limit, 7 fills at once in Node.
"Themed" locks in the real long across answers (4 on Mon-Thu, 1 on Fri-Sat, 7
on Sun).

| | Open grid filled | Median | Themed filled | Themed, proved impossible |
|---|---|---|---|---|
| Mon-Thu | 47/48 | 0.4-0.7 s | 36/48 | 12 |
| Fri-Sat | 13/24 | 10-13 s | 14/24 | 0 |
| Sun | 11/12 | 4.4 s | 4/12 | 6 |

- In a Chromium worker, one fill at a time, Mon-Thu medians are 0.2 s open and
  0.08 s themed. Loading 557,610 words takes 0.6 s and 237 MB of memory. The
  WASM file is 1.4 MB (0.5 MB gzipped).
- **The score limit matters most.** Of the 25 fills that ran out of time, a
  limit of 40 rescued 19 and 30 rescued 22 (8 s each). New random seeds rescued
  1; Spread the Wordlist at 50 rescued 5. Of the 18 proved impossible, 15 fill
  at 40 and all 18 at 30.
- **Live analysis** (propagation, no search) takes a median 17-48 ms, at most
  138 ms, in the browser. It located the problem in 14 of the 18 impossible
  grids and raised no false alarms on the other 66.
- **Corner fill** (top-left 7x7 of 36 themed grids) worked every time, median
  0.13 s. In 5 the chosen corner left the rest impossible; checking the rest
  and retrying up to 6 times cut that to 3.

## 9. Wordlist sources

| List | License | Status |
|---|---|---|
| Collaborative Word List (Crossword-Nexus) | MIT | Downloaded. Redistributable. |
| Chris Jones (christophsjones/crossword-wordlist) | None declared | Downloaded. Personal use only; do not ship. |
| Spread the Wordlist | CC BY-NC-SA 4.0 (per its site, checked 2026-12-24) | Not downloaded. The site allows use in free products with attribution, and selling puzzles made with it. |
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
- **M3 Editor** — engine spike (ingrid_core in WASM; done, section 8), then
  the editor in three steps:
  1. Grid editing, stats, saving. **Done 2026-12-24.**
  2. Engine behind its interface, live viability, ranked candidates, the
     answer panel for the selected slot, autofill for the grid or a region.
     **Done 2026-12-24.**
  3. Clues with past clues alongside; `.puz` and `.ipuz` export.
     **Done 2026-12-24.**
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

**2026-12-24** — M3 spike and step 1. Tested ingrid_core on 84 archive block
patterns (section 8), agreed the editor design, then added the patched engine
copy (`engine/vendor/ingrid_core/`, tested in `engine/tests/fill.rs`; not yet
called from the page) and the Grid page: `web/src/core/grid/` (grid and
numbering, stats, editing with undo, saved puzzles) and `web/src/ui/grid/`.
Tabs showing the same puzzle follow each other. Known gaps: typing needs a
physical keyboard; undo history is lost on reload or when switching puzzles;
until export exists, clearing the browser's site data loses saved puzzles.

**2026-12-24, later** — M3 step 2. `engine/src/filler.rs` (analysis, ranking,
grid and area fill), `web/src/core/grid/assistant.ts` (keeps the engine in step
with the grid), and in `web/src/ui/grid/` the autofill box, candidates, panel
tabs and grid tints. Rechecked on the 84 benchmark grids: no given letter
changed, no answer repeated, no viable grid marked dead. The dev build now
compiles the engine optimized. Known gaps: only identical answers count as
duplicates (CAT and CATS can both appear); an area cannot be marked by touch;
Safari and Firefox untested. Next: step 3 — clues with past clues alongside,
`.puz` and `.ipuz` export.

**2026-12-24, later still** — M3 step 3. `web/src/core/files/` (`puz.ts`,
`ipuz.ts`, `export.ts`), clues and author in the saved puzzle (older saves
still open), and in `web/src/ui/grid/` the clue list and export menu. The
`.puz` layout follows the community's description of the format; checksums and
clue order were confirmed with a separately written reader, but no file has
been opened in Across Lite or Crossfire yet. Known gaps: pearl cannot read
either format back in; `.puz` is Latin-1, so other characters are replaced and
the message says which had no equivalent; the grid's undo does not cover clues;
rebus and circles are not supported. Next: M4 — wordlist curation.

**2026-12-24, import** — `.puz` and `.ipuz` import in `web/src/core/files/`
(`readPuz.ts`, `readIpuz.ts`, shared parts in `read.ts`, entry point
`import.ts`), with an Import button. All 18,420 archive puzzles whose squares
are plain letters came back the same after export and import in both formats
(local check, not in the repo), apart from characters `.puz` cannot hold.
That run found `.puz` files whose checksum starts with `{` being taken for
`.ipuz`; fixed and tested. Known gaps: no file made by another program has been
tried; grids over 50×50 are refused; the longest word the engine knows is 21
letters, so longer entries always show as unfillable.
