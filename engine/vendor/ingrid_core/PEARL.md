# pearl's copy of ingrid_core

Source: <https://github.com/rf-/ingrid_core>, version 2.0.0, commit
`a2a84025fa5abd298ad82a922b89690a986f3c14` (2026-10-10). MIT, see `LICENSE`.

Why a copy: the published crate cannot run in a browser, and pearl needs two
options it does not have.

## Changes

In `src/backtracking_search.rs`, each marked with a `pearl:` comment:

- The clock comes from `web-time`. The standard library's panics in browser
  WASM.
- `find_fill` takes a `seed`. Upstream always starts from 0, so it can only
  ever return one fill for a grid.
- `find_fill` takes a `region`: which slots to fill. The others are left open,
  but kept to letters that leave each of them at least one option.

Left out, with nothing else changed to suit:

- The command-line program, and the copy of Spread the Wordlist it embeds
  (CC BY-NC-SA 4.0, not MIT).
- The optional `serde` support.
- Upstream's own tests, which need that wordlist. pearl's changes are tested
  in `engine/tests/fill.rs`.

`Cargo.toml` lists only the dependencies that remain. All offer MIT or
Apache-2.0; two also carry Unicode data under Unicode-3.0.
