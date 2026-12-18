//! pearl's fill engine.
//!
//! This crate compiles to WebAssembly and runs inside a Web Worker in the
//! browser. The web app talks to it only through `web/src/core/engine/`, so
//! the engine behind that interface can be replaced.
//!
//! For now it exposes only a version string: enough to prove that Rust code
//! is built, shipped, loaded and called from the page. The fill engine itself
//! arrives with the engine spike (see PLAN.md, milestone M3).

use wasm_bindgen::prelude::*;

/// The engine's version, as declared in Cargo.toml.
#[wasm_bindgen]
pub fn version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn version_matches_the_manifest() {
        assert_eq!(version(), env!("CARGO_PKG_VERSION"));
    }
}
