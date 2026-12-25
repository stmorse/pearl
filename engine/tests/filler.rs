//! Tests of pearl's own layer, on tiny made-up wordlists.

use std::collections::HashSet;
use std::time::Duration;

use pearl_engine::Engine;
use pearl_engine::filler::{Filler, Outcome, Rest};

const LIMIT: Duration = Duration::from_secs(5);

/// Makes TAP/ORE/NET or its transpose, and nothing else.
const SQUARE: &str = "tap;60\nore;60\nnet;60\nton;60\nare;60\npet;60";

fn filler(words: &str) -> Filler {
    Filler::new(words.into())
}

fn all_strings(lengths: std::ops::RangeInclusive<u32>, letters: &str) -> String {
    let mut list = String::new();
    for length in lengths {
        let mut words = vec![String::new()];
        for _ in 0..length {
            words = words
                .iter()
                .flat_map(|w| letters.chars().map(move |c| format!("{w}{c}")))
                .collect();
        }
        for word in words {
            list += &format!("{word};50\n");
        }
    }
    list
}

#[test]
fn fills_the_grid_without_repeating_an_answer() {
    let Outcome::Filled { cells, rest } = filler(SQUARE).fill(3, ".........", None, 50, 1, LIMIT)
    else {
        panic!("should fill");
    };
    assert!(
        ["taporenet", "tonarepet"].contains(&cells.as_str()),
        "{cells}"
    );
    assert_eq!(rest, Rest::Fillable);
}

#[test]
fn keeps_given_letters_and_finds_the_only_fill() {
    let filled = filler(SQUARE).fill(3, "..p......", None, 50, 1, LIMIT);
    assert_eq!(
        filled,
        Outcome::Filled {
            cells: "taporenet".into(),
            rest: Rest::Fillable
        }
    );
}

#[test]
fn respects_the_minimum_score() {
    let words = SQUARE.replace("ore;60", "ore;40");
    assert_eq!(
        filler(&words).fill(3, ".........", None, 50, 1, LIMIT),
        Outcome::Impossible
    );
    assert!(matches!(
        filler(&words).fill(3, ".........", None, 40, 1, LIMIT),
        Outcome::Filled { .. }
    ));
}

#[test]
fn numbers_slots_as_the_page_does() {
    // Down slots in reading order of their first squares: column 0 starts
    // lower than column 1, so it comes second.
    let mut filler = filler("ab;50\ncd;50\nac;50\nbx;50\nefg;50");
    let analysis = filler.analyze(2, "#ecfdg", 1);
    let scores: Vec<_> = analysis.slots.iter().map(|slot| slot.score).collect();
    assert_eq!(scores, [None, None, Some(50), Some(50)]);
}

#[test]
fn reports_what_fits() {
    let analysis = filler(SQUARE).analyze(3, "t........", 50);
    let across = &analysis.slots[0];
    let words: HashSet<_> = across.best.iter().map(|c| c.word.as_str()).collect();
    assert_eq!((across.count, words), (2, HashSet::from(["tap", "ton"])));
    assert!(
        across
            .best
            .iter()
            .all(|c| c.score == 60 && c.leaves == Some(1))
    );
    // First row: a given square, then A or O, then P or N.
    assert_eq!(analysis.letters[..3], [26, 2, 2]);
    assert!(analysis.slots.iter().all(|slot| !slot.dead));
}

#[test]
fn scores_finished_entries_and_does_not_offer_them_again() {
    let mut filler = filler("cat;70\ncot;30\ncut;50");
    let analysis = filler.analyze(3, "cat###c.t###xyz", 20);
    assert_eq!(analysis.slots[0].score, Some(70));
    assert_eq!(analysis.slots[2].score, None);
    let offered: Vec<_> = analysis.slots[1]
        .best
        .iter()
        .map(|c| c.word.as_str())
        .collect();
    assert_eq!(offered, ["cut", "cot"]);
}

#[test]
fn marks_a_hopeless_entry_without_condemning_the_rest() {
    let analysis = filler(SQUARE).analyze(3, "z..###...", 50);
    assert_eq!((analysis.slots[0].dead, analysis.slots[0].count), (true, 0));
    assert_eq!(analysis.letters, [26, 0, 0, 26, 26, 26, 5, 4, 4]);
    assert!(!analysis.slots[1].dead);
}

#[test]
fn fills_only_the_area_even_if_another_part_is_hopeless() {
    let mut filler = filler(SQUARE);
    let area = |rows: [bool; 3]| rows.map(|on| [on; 3]).concat();
    let bottom = area([false, false, true]);

    let Outcome::Filled { cells, rest } = filler.fill(3, "...###...", Some(&bottom), 50, 1, LIMIT)
    else {
        panic!("should fill");
    };
    assert_eq!(
        (&cells[..6], cells[6..].contains('.'), rest),
        ("...###", false, Rest::Fillable)
    );

    let Outcome::Filled { cells, rest } = filler.fill(3, "z..###...", Some(&bottom), 50, 1, LIMIT)
    else {
        panic!("should fill");
    };
    assert_eq!(
        (&cells[..6], cells[6..].contains('.'), rest),
        ("z..###", false, Rest::Stuck)
    );
}

#[test]
fn an_area_must_hold_a_whole_entry() {
    let mut filler = filler(SQUARE);
    let corner: Vec<bool> = (0..9).map(|i| i == 0).collect();
    assert_eq!(
        filler.fill(3, ".........", Some(&corner), 50, 1, LIMIT),
        Outcome::NothingToFill
    );
    // Unless that square is all an entry still needs.
    let filled = filler.fill(3, ".ap......", Some(&corner), 50, 1, LIMIT);
    assert_eq!(
        filled,
        Outcome::Filled {
            cells: "tap......".into(),
            rest: Rest::Fillable
        }
    );
    assert_eq!(
        filler.fill(3, "taporenet", None, 50, 1, LIMIT),
        Outcome::NothingToFill
    );
}

#[test]
fn an_area_fill_leaves_the_rest_fillable_when_it_can() {
    // The top row can be any of these, but only TAP and TON lead to a square.
    let words = format!("{SQUARE}\npat;90\ntea;90\nate;90\neat;90");
    let mut filler = filler(&words);
    let top: Vec<bool> = (0..9).map(|i| i < 3).collect();
    let Outcome::Filled { rest, .. } = filler.fill(3, ".........", Some(&top), 50, 1, LIMIT) else {
        panic!("should fill");
    };
    assert_eq!(rest, Rest::Fillable);
}

#[test]
fn gives_up_when_time_runs_out() {
    let mut filler = filler(&all_strings(5..=5, "abcde"));
    let outcome = filler.fill(5, &".".repeat(25), None, 50, 1, Duration::ZERO);
    assert!(matches!(
        outcome,
        Outcome::OutOfTime | Outcome::Filled { .. }
    ));
}

#[test]
fn copes_with_grids_that_have_nothing_in_them() {
    let mut filler = filler(SQUARE);
    assert!(filler.analyze(3, "#########", 50).slots.is_empty());
    assert_eq!(
        filler.fill(3, "#########", None, 50, 1, LIMIT),
        Outcome::NothingToFill
    );
    // Longer than any word in the list.
    assert!(filler.analyze(25, &".".repeat(25), 50).slots[0].dead);
}

#[test]
fn speaks_json_to_the_page() {
    let mut engine = Engine::new("cat;70\ncut;50".into());
    assert_eq!(engine.word_count(), 2);
    assert_eq!(
        engine.analyze(3, "c.t", 50),
        r#"{"letters":[26, 2, 26],"slots":[{"count":2,"dead":false,"score":null,"best":[["cat",70,null],["cut",50,null]]}]}"#
    );
    assert_eq!(engine.fill(3, "c.t", None, 60, 1, 1000), "filled cat");
    assert_eq!(engine.fill(3, "c.t", None, 80, 1, 1000), "impossible");
}

#[test]
fn handles_entries_longer_than_any_word() {
    // An imported grid can be larger than the ones pearl makes.
    let words = all_strings(2..=3, "ab");
    let mut filler = filler(&words);
    let open = ".".repeat(30 * 2);
    let analysis = filler.analyze(30, &open, 50);
    assert!(analysis.slots[0].dead);
    assert!(!analysis.slots[2].dead);
    assert_eq!(
        filler.fill(30, &open, None, 50, 1, LIMIT),
        Outcome::Impossible
    );
    let finished = "a".repeat(30);
    assert!(filler.analyze(30, &finished, 50).slots[0].score.is_none());
}
