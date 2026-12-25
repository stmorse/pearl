# pearl

A crossword constructor's workbench that runs entirely in your browser.

> **Status: early development.** Search works, and puzzles can be
> built, autofilled, clued and saved. `.puz` and `.ipuz` files can be opened
> and written. The theme explorer and wordlist curation are not built yet.

## What it will do

- **Constructor tools.** Pattern and regex search across your wordlists, with
  usage history for each answer. Clue search across a puzzle archive.
- **Theme explorer.** Find past puzzles with a similar revealer, a similar
  mechanism, or similar subject matter — by meaning, not just by matching
  text.
- **Wordlist curation.** Review and adjust scores, add entries, and keep your
  edits separate from the lists they are built on.
- **Grid editor.** Build and fill grids with autofill, with the search tools
  available in place for whichever slot you are working on.

## How it works

pearl is a static site. Searching, autofill, and editing all run in your
browser; there is no server and nothing you load is uploaded anywhere. The
fill engine is compiled to WebAssembly and runs in a background thread.

Some features can optionally use a language model that you run yourself (for
example through [Ollama](https://ollama.com)). Everything else works without
one.

## Puzzle data

pearl does not include or download any published puzzles. It ships with
derived data only: theme summaries and answer-usage statistics.

Features that need actual clues or grids — clue search, past clues while
writing your own, opening a full past puzzle — work once you connect a
**puzzle pack** built from an archive you supply. The pack is read locally and
stays in your browser.

## Development

The project has three parts:

| Folder | What | Tooling |
|---|---|---|
| `web/` | The app | Vite, React, TypeScript |
| `engine/` | The fill engine | Rust, compiled to WebAssembly |
| `pipeline/` | Offline data preparation | Python |

### Prerequisites

- [Node.js](https://nodejs.org) 24 or later
- [Rust](https://rustup.rs), with the WebAssembly target:
  `rustup target add wasm32-unknown-unknown`
- [uv](https://docs.astral.sh/uv/) (it installs the right Python for you)

### Run the app

```bash
cd web
npm install
npm run dev
```

This compiles the engine to WebAssembly and starts the app at
<http://localhost:5173>. `npm run build` produces the static site in
`web/dist/`.

### Fetch wordlists

```bash
cd pipeline
uv sync
uv run pearl wordlists fetch
```

Lists are downloaded into `data/wordlists/`, each pinned to an exact upstream
commit and recorded with its license. `data/` is never committed.

### Build a puzzle pack

With an archive of puzzle files in `data/nyt_puzzles/` (one
`YYYY-MM-DD.json` per puzzle, in the NYT API's format):

```bash
cd pipeline
uv run pearl archive ingest
uv run pearl pack build
```

The first command builds a local database and later only reads new or changed
files. The second writes `data/packs/nyt.pearlpack`, for your own use only.

To see how often each word has been used, also build the usage statistics:

```bash
uv run pearl stats export
```

The development server picks up whatever is in `data/`; reload the page after
rebuilding something. Production builds do not include any of it.

### Tests

```bash
cd web && npm test
cd engine && cargo test
cd pipeline && uv run pytest
```

See [PLAN.md](PLAN.md) for the design and roadmap.

## The name

"Pearl" is the meaning of the Greek *margaritēs*, the origin of the name
Margaret — as in Margaret Farrar, the first crossword editor of The New York
Times, and, as it happens, the name of the person who first taught the author
crosswords.

## License

The code is released under the [MIT License](LICENSE). Wordlists and other
third-party data keep their own licenses.

The fill engine is a modified copy of
[ingrid_core](https://github.com/rf-/ingrid_core) by Ryan Fitzgerald, also MIT;
see [what was changed](engine/vendor/ingrid_core/PEARL.md).
