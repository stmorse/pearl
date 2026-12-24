//! pearl's fill engine.
//!
//! This crate compiles to WebAssembly and runs inside a Web Worker in the
//! browser. The web app talks to it only through `web/src/core/engine/`, so
//! the engine behind that interface can be replaced. This file is the thin
//! layer JavaScript sees; the work is in `filler.rs`.

pub mod filler;

use std::fmt::Write;
use std::time::Duration;

use wasm_bindgen::prelude::*;

use filler::{Analysis, Filler, Outcome, Rest};

#[wasm_bindgen]
pub struct Engine {
    filler: Filler,
}

#[wasm_bindgen]
impl Engine {
    /// `words` is one `word;score` per line, lowercase a-z only.
    #[wasm_bindgen(constructor)]
    #[must_use]
    pub fn new(words: String) -> Engine {
        Engine {
            filler: Filler::new(words),
        }
    }

    #[wasm_bindgen(js_name = wordCount)]
    #[must_use]
    pub fn word_count(&self) -> usize {
        self.filler.word_count()
    }

    /// JSON for `RawAnalysis` in `web/src/core/engine/protocol.ts`.
    #[must_use]
    pub fn analyze(&mut self, width: usize, cells: &str, min_score: u16) -> String {
        analysis_json(&self.filler.analyze(width, cells, min_score))
    }

    /// `area` has a `1` for each square to fill and a `0` for the rest.
    /// Returns a word for how it went, then the filled grid if there is one.
    #[must_use]
    pub fn fill(
        &mut self,
        width: usize,
        cells: &str,
        area: Option<String>,
        min_score: u16,
        seed: u32,
        limit_ms: u32,
    ) -> String {
        let area: Option<Vec<bool>> = area.map(|area| area.chars().map(|c| c == '1').collect());
        let limit = Duration::from_millis(limit_ms.into());
        match self
            .filler
            .fill(width, cells, area.as_deref(), min_score, seed.into(), limit)
        {
            Outcome::Filled {
                cells,
                rest: Rest::Fillable,
            } => format!("filled {cells}"),
            Outcome::Filled {
                cells,
                rest: Rest::Stuck,
            } => format!("rest-stuck {cells}"),
            Outcome::Filled {
                cells,
                rest: Rest::Unknown,
            } => format!("rest-unknown {cells}"),
            Outcome::Impossible => "impossible".into(),
            Outcome::OutOfTime => "out-of-time".into(),
            Outcome::NothingToFill => "nothing-to-fill".into(),
        }
    }
}

/// Words are a-z only, so nothing here needs escaping.
fn analysis_json(analysis: &Analysis) -> String {
    let optional = |value: Option<u32>| value.map_or("null".into(), |value| value.to_string());
    let mut json = format!("{{\"letters\":{:?},\"slots\":[", analysis.letters);
    for (i, slot) in analysis.slots.iter().enumerate() {
        let comma = if i > 0 { "," } else { "" };
        let score = optional(slot.score.map(u32::from));
        let _ = write!(
            json,
            "{comma}{{\"count\":{},\"dead\":{},\"score\":{score},\"best\":[",
            slot.count, slot.dead
        );
        for (j, candidate) in slot.best.iter().enumerate() {
            let comma = if j > 0 { "," } else { "" };
            let leaves = optional(candidate.leaves);
            let _ = write!(
                json,
                "{comma}[\"{}\",{},{leaves}]",
                candidate.word, candidate.score
            );
        }
        json.push_str("]}");
    }
    json.push_str("]}");
    json
}
