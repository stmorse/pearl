//! Checks on pearl's changes to `ingrid_core`: the seed and region fill.
//!
//! The wordlist is made up (every string of a, b, c and d of the needed
//! lengths), so no real list is needed and any grid this small can be filled.

use ingrid_core::backtracking_search::find_fill;
use ingrid_core::grid_config::{
    OwnedGridConfig, generate_grid_config_from_template_string, render_grid,
};
use ingrid_core::word_list::{WordList, WordListSourceConfig, WordListSourceConfigProvider};

fn all_strings(length: usize) -> Vec<String> {
    (0..length).fold(vec![String::new()], |words, _| {
        words
            .iter()
            .flat_map(|word| "abcd".chars().map(move |letter| format!("{word}{letter}")))
            .collect()
    })
}

fn config(template: &str) -> OwnedGridConfig {
    let words: String = (2..=5)
        .flat_map(all_strings)
        .map(|word| format!("{word};50\n"))
        .collect();
    let list = WordList::new(
        vec![WordListSourceConfig {
            id: "0".into(),
            enabled: true,
            provider: WordListSourceConfigProvider::FileContents {
                contents: words.leak(),
            },
            normalization: None,
        }],
        None,
        Some(5),
        None,
    );
    generate_grid_config_from_template_string(list, template, 50)
}

fn fill(config: &OwnedGridConfig, seed: u64, region: Option<&[bool]>) -> String {
    let grid = config.to_config_ref();
    let result = find_fill(&grid, None, seed, region, None).expect("this grid can be filled");
    render_grid(&grid, &result.choices)
}

const OPEN: &str = ".....\n.....\n.....\n.....\n.....\n";

#[test]
fn a_seed_repeats_its_fill_and_another_seed_gives_a_different_one() {
    let config = config(OPEN);
    let first = fill(&config, 1, None);
    assert_eq!(first.chars().filter(char::is_ascii_lowercase).count(), 25);
    assert_eq!(first, fill(&config, 1, None));
    assert_ne!(first, fill(&config, 5000, None));
}

#[test]
fn region_fill_touches_only_the_region() {
    let config = config(OPEN);
    // Only the first two across entries.
    let mut chosen = 0;
    let region: Vec<bool> = config
        .slot_configs
        .iter()
        .map(|slot| {
            let across_top = slot.slot_key().contains("across") && slot.start_cell.1 < 2;
            chosen += usize::from(across_top);
            across_top
        })
        .collect();
    assert_eq!(chosen, 2);

    let filled = fill(&config, 1, Some(&region));
    let rows: Vec<&str> = filled.lines().collect();
    for (y, row) in rows.iter().enumerate() {
        let letters = row.chars().filter(char::is_ascii_lowercase).count();
        assert_eq!(letters, if y < 2 { 5 } else { 0 }, "row {y} of\n{filled}");
    }
}
