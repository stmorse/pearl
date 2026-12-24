//! What pearl asks of the fill engine: how a grid stands, and fills for it.
//!
//! Grids arrive as text, one character per square, row by row: `#` for a
//! block, `.` for an empty square, and lowercase letters. Slots are numbered
//! as in `web/src/core/grid/grid.ts`: acrosses then downs, in reading order.

use std::time::Duration;

use ingrid_core::backtracking_search::{FillFailure, find_fill};
use ingrid_core::grid_config::{
    Direction, GridConfig, SlotConfig, SlotSpec, generate_all_slot_options, generate_slot_configs,
    sort_slot_options,
};
use ingrid_core::types::{GlyphId, WordId};
use ingrid_core::util::build_glyph_counts_by_cell;
use ingrid_core::word_list::{WordList, WordListSourceConfig, WordListSourceConfigProvider};
use web_time::Instant;

/// How many candidates to list for each slot.
const LISTED: usize = 100;

/// After filling an area, how many fills to try in search of one that leaves
/// the rest of the grid fillable, and how long to spend checking each.
const AREA_TRIES: u64 = 6;
const REST_CHECK: Duration = Duration::from_secs(2);

/// A letter count no word can reach; stands for "anything goes".
const ANY: u64 = u64::MAX;

pub struct Filler {
    words: WordList,
}

pub struct Candidate {
    pub word: String,
    pub score: u16,
    /// The fewest words this would leave any one crossing entry.
    /// `None` if it crosses nothing still open.
    pub leaves: Option<u32>,
}

pub struct SlotReport {
    /// How many words fit here, given what fits in the entries that cross it.
    pub count: usize,
    /// No word fits. Its crossings are then judged as if it were not there,
    /// so that one bad spot does not condemn the whole grid.
    pub dead: bool,
    /// For a finished entry, its score, if the wordlist has it.
    pub score: Option<u16>,
    /// The best candidates, best first. Empty for a finished entry.
    pub best: Vec<Candidate>,
}

pub struct Analysis {
    pub slots: Vec<SlotReport>,
    /// For each empty square, how many letters could still go there. Blocks
    /// and filled squares hold 26.
    pub letters: Vec<u32>,
}

/// Whether the squares outside a filled area can still be filled.
#[derive(Debug, PartialEq, Eq, Clone, Copy)]
pub enum Rest {
    Fillable,
    Stuck,
    /// There was not enough time to find out.
    Unknown,
}

#[derive(Debug, PartialEq, Eq)]
pub enum Outcome {
    /// The whole grid, with the new letters in place.
    Filled {
        cells: String,
        rest: Rest,
    },
    /// Proved: no fill exists with these words.
    Impossible,
    OutOfTime,
    /// No unfinished entry has all its empty squares in the area.
    NothingToFill,
}

struct Grid {
    width: usize,
    height: usize,
    cells: Vec<char>,
}

impl Grid {
    fn new(width: usize, text: &str) -> Grid {
        let cells: Vec<char> = text.chars().collect();
        assert!(
            width > 0 && cells.len().is_multiple_of(width),
            "a grid must be a rectangle"
        );
        Grid {
            width,
            height: cells.len() / width,
            cells,
        }
    }

    fn slots(&self) -> Vec<SlotSpec> {
        let open = |x: usize, y: usize| {
            x < self.width && y < self.height && self.cells[y * self.width + x] != '#'
        };
        let mut found = vec![];
        for direction in [Direction::Across, Direction::Down] {
            let (dx, dy) = if direction == Direction::Across {
                (1, 0)
            } else {
                (0, 1)
            };
            for y in 0..self.height {
                for x in 0..self.width {
                    let starts = x < dx || y < dy || !open(x - dx, y - dy);
                    if !open(x, y) || !starts {
                        continue;
                    }
                    let length = (0..).take_while(|i| open(x + i * dx, y + i * dy)).count();
                    if length > 1 {
                        found.push(SlotSpec {
                            start_cell: (x, y),
                            direction,
                            length,
                        });
                    }
                }
            }
        }
        found
    }
}

/// Where a grid stands once every slot has been cut down to words that agree
/// with something in each slot it crosses.
struct Standing {
    slots: Vec<SlotConfig>,
    fill: Vec<Option<GlyphId>>,
    options: Vec<Vec<WordId>>,
    dead: Vec<bool>,
    finished: Vec<bool>,
}

impl Filler {
    /// `words` is one `word;score` per line, lowercase a-z only.
    #[must_use]
    pub fn new(words: String) -> Filler {
        let source = WordListSourceConfig {
            id: "0".into(),
            enabled: true,
            // The list lives as long as the worker does, so leaking it is fine.
            provider: WordListSourceConfigProvider::FileContents {
                contents: words.leak(),
            },
            normalization: None,
        };
        let mut words = WordList::new(vec![source], None, None, None);
        // Copies kept for editing the list, which pearl does elsewhere.
        words.source_states.clear();
        Filler { words }
    }

    #[must_use]
    pub fn word_count(&self) -> usize {
        self.words.word_id_by_string.len()
    }

    #[must_use]
    pub fn analyze(&mut self, width: usize, cells: &str, min_score: u16) -> Analysis {
        let grid = Grid::new(width, cells);
        let standing = self.standing(&grid, min_score);
        let Standing {
            slots,
            fill,
            options,
            dead,
            finished,
        } = &standing;

        let counts: Vec<_> = slots
            .iter()
            .map(|slot| build_glyph_counts_by_cell(&self.words, slot.length, &options[slot.id]))
            .collect();

        let mut letters: Vec<u32> = vec![26; grid.cells.len()];
        for slot in slots {
            for (cell, &index) in slot.cell_fill_indices(width).iter().enumerate() {
                if fill[index].is_none() {
                    let possible = counts[slot.id][cell].iter().filter(|&&n| n > 0).count() as u32;
                    letters[index] = letters[index].min(if dead[slot.id] { 0 } else { possible });
                }
            }
        }

        let reports = slots
            .iter()
            .map(|slot| {
                let id = slot.id;
                if finished[id] {
                    let word = &self.words.words[slot.length][options[id][0]];
                    let score = (!word.hidden).then_some(word.score);
                    return SlotReport {
                        count: 1,
                        dead: false,
                        score,
                        best: vec![],
                    };
                }
                // For each square, the letter counts of the entry crossing it there.
                let crossed: Vec<Option<&Vec<u32>>> = slot
                    .crossings
                    .iter()
                    .map(|crossing| {
                        let crossing = crossing.as_ref()?;
                        let other = crossing.other_slot_id;
                        (!dead[other] && !finished[other])
                            .then(|| &counts[other][crossing.other_slot_cell])
                    })
                    .collect();
                let empty = slot.fill(fill, width);
                let mut ranked: Vec<(f32, WordId, Option<u32>)> = options[id]
                    .iter()
                    .map(|&word_id| {
                        let word = &self.words.words[slot.length][word_id];
                        let left = word.glyphs.iter().zip(&crossed).zip(&empty).filter_map(
                            |((&glyph, counts), given)| {
                                if given.is_some() {
                                    None
                                } else {
                                    counts.map(|c| c[glyph])
                                }
                            },
                        );
                        let (mut ease, mut leaves) = (0.0, None);
                        for count in left {
                            ease += (count as f32).log10();
                            leaves = Some(leaves.map_or(count, |least: u32| least.min(count)));
                        }
                        // The same balance the engine strikes when it picks words.
                        let value = ease / slot.length as f32 * 900.0 + f32::from(word.score) * 5.0;
                        (value, word_id, leaves)
                    })
                    .collect();
                ranked.sort_by(|a, b| b.0.total_cmp(&a.0).then(a.1.cmp(&b.1)));
                let best = ranked
                    .iter()
                    .take(LISTED)
                    .map(|&(_, word_id, leaves)| {
                        let word = &self.words.words[slot.length][word_id];
                        Candidate {
                            word: word.normalized_string.clone(),
                            score: word.score,
                            leaves,
                        }
                    })
                    .collect();
                SlotReport {
                    count: options[id].len(),
                    dead: dead[id],
                    score: None,
                    best,
                }
            })
            .collect();

        Analysis {
            slots: reports,
            letters,
        }
    }

    /// Fill the grid, or only `area` (one entry per square). Letters already
    /// there are never changed. Different seeds give different fills.
    #[must_use]
    pub fn fill(
        &mut self,
        width: usize,
        cells: &str,
        area: Option<&[bool]>,
        min_score: u16,
        seed: u64,
        limit: Duration,
    ) -> Outcome {
        let started = Instant::now();
        let mut best = None;
        for attempt in 0..AREA_TRIES {
            let left = limit.saturating_sub(started.elapsed());
            // Far enough apart that attempts do not retrace each other's restarts.
            let seed = seed.wrapping_add(attempt * 1_000_003);
            let (filled, already_stuck) =
                match self.fill_once(width, cells, area, min_score, seed, left) {
                    Ok(result) => result,
                    Err(failure) => return best.unwrap_or(failure),
                };
            let rest = if area.is_none() {
                Rest::Fillable
            } else if already_stuck {
                Rest::Stuck
            } else {
                match self.fill_once(width, &filled, None, min_score, seed, REST_CHECK) {
                    Ok(_) | Err(Outcome::NothingToFill) => Rest::Fillable,
                    Err(Outcome::OutOfTime) => Rest::Unknown,
                    Err(_) => Rest::Stuck,
                }
            };
            let outcome = Outcome::Filled {
                cells: filled,
                rest,
            };
            // Trying again cannot help if the trouble was there before.
            if rest != Rest::Stuck || already_stuck {
                return outcome;
            }
            best = Some(outcome);
        }
        best.unwrap_or(Outcome::OutOfTime)
    }

    /// One fill, and whether some entry outside the area was already hopeless.
    fn fill_once(
        &mut self,
        width: usize,
        cells: &str,
        area: Option<&[bool]>,
        min_score: u16,
        seed: u64,
        limit: Duration,
    ) -> Result<(String, bool), Outcome> {
        let mut grid = Grid::new(width, cells);
        let Standing {
            slots,
            fill,
            mut options,
            dead,
            finished,
        } = self.standing(&grid, min_score);

        let wanted: Vec<bool> = slots
            .iter()
            .map(|slot| {
                !finished[slot.id]
                    && slot
                        .cell_fill_indices(width)
                        .iter()
                        .all(|&index| fill[index].is_some() || area.is_none_or(|area| area[index]))
            })
            .collect();
        if !wanted.contains(&true) {
            return Err(Outcome::NothingToFill);
        }
        if slots.iter().any(|slot| wanted[slot.id] && dead[slot.id]) {
            return Err(Outcome::Impossible);
        }

        // Hopeless entries elsewhere are left out: they would fail any search.
        let kept: Vec<usize> = (0..slots.len()).filter(|&id| !dead[id]).collect();
        let specs: Vec<SlotSpec> = kept.iter().map(|&id| slots[id].slot_spec()).collect();
        let region: Vec<bool> = kept.iter().map(|&id| wanted[id]).collect();
        let mut options: Vec<Vec<WordId>> = kept
            .iter()
            .map(|&id| std::mem::take(&mut options[id]))
            .collect();
        let (configs, crossing_count) = generate_slot_configs(&specs);
        sort_slot_options(&self.words, &configs, &mut options);

        let config = GridConfig {
            word_list: &self.words,
            fill: &fill,
            slot_configs: &configs,
            slot_options: &options,
            width,
            height: grid.height,
            crossing_count,
            abort: None,
        };
        let found =
            find_fill(&config, Some(limit), seed, Some(&region), None).map_err(|failure| {
                match failure {
                    FillFailure::HardFailure => Outcome::Impossible,
                    _ => Outcome::OutOfTime,
                }
            })?;
        for choice in &found.choices {
            let slot = &configs[choice.slot_id];
            let word = &self.words.words[slot.length][choice.word_id];
            for (index, letter) in slot
                .cell_fill_indices(width)
                .into_iter()
                .zip(word.normalized_string.chars())
            {
                grid.cells[index] = letter;
            }
        }
        Ok((grid.cells.iter().collect(), dead.contains(&true)))
    }

    fn standing(&mut self, grid: &Grid, min_score: u16) -> Standing {
        let (slots, _) = generate_slot_configs(&grid.slots());
        let longest = slots.iter().map(|slot| slot.length).max().unwrap_or(0);
        while self.words.words.len() <= longest {
            self.words.words.push(vec![]);
        }
        let fill: Vec<Option<GlyphId>> = grid
            .cells
            .iter()
            .map(|&cell| (!matches!(cell, '#' | '.')).then(|| self.words.glyph_id_for_char(cell)))
            .collect();
        let mut options =
            generate_all_slot_options(&mut self.words, &fill, &slots, grid.width, min_score);
        let finished: Vec<bool> = slots
            .iter()
            .map(|slot| slot.complete_fill(&fill, grid.width).is_some())
            .collect();

        // An answer already in the grid cannot be used again.
        for slot in slots.iter().filter(|slot| finished[slot.id]) {
            let used = options[slot.id][0];
            for other in slots
                .iter()
                .filter(|s| !finished[s.id] && s.length == slot.length)
            {
                options[other.id].retain(|&word| word != used);
            }
        }

        let mut dead: Vec<bool> = options.iter().map(Vec::is_empty).collect();
        let mut possible: Vec<Vec<u64>> = slots
            .iter()
            .map(|slot| self.letter_sets(slot.length, &options[slot.id]))
            .collect();

        // Keep cutting until nothing changes.
        let mut queue: Vec<usize> = (0..slots.len()).rev().collect();
        while let Some(id) = queue.pop() {
            if dead[id] || finished[id] {
                continue;
            }
            let allowed: Vec<u64> = slots[id]
                .crossings
                .iter()
                .map(|crossing| match crossing {
                    Some(c) if !dead[c.other_slot_id] => {
                        possible[c.other_slot_id][c.other_slot_cell]
                    }
                    _ => ANY,
                })
                .collect();
            let words = &self.words.words[slots[id].length];
            let fits = |&word: &WordId| {
                words[word]
                    .glyphs
                    .iter()
                    .zip(&allowed)
                    .all(|(&glyph, set)| set >> glyph & 1 == 1)
            };
            let before = options[id].len();
            let kept: Vec<WordId> = options[id].iter().copied().filter(fits).collect();
            if kept.len() == before {
                continue;
            }
            dead[id] = kept.is_empty();
            let now = self.letter_sets(slots[id].length, &kept);
            for (cell, crossing) in slots[id].crossings.iter().enumerate() {
                if let Some(crossing) = crossing
                    && !dead[id]
                    && now[cell] != possible[id][cell]
                    && !queue.contains(&crossing.other_slot_id)
                {
                    queue.push(crossing.other_slot_id);
                }
            }
            options[id] = kept;
            possible[id] = now;
        }
        Standing {
            slots,
            fill,
            options,
            dead,
            finished,
        }
    }

    /// For each square of a slot, the letters these words put there, as bits.
    fn letter_sets(&self, length: usize, words: &[WordId]) -> Vec<u64> {
        let mut sets = vec![0; length];
        for &word in words {
            for (set, &glyph) in sets.iter_mut().zip(&self.words.words[length][word].glyphs) {
                *set |= 1 << glyph;
            }
        }
        sets
    }
}
