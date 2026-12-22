-- Tables shared by the working database and the puzzle pack.
-- This is the pack format: bump SCHEMA_VERSION in db.py when it changes.

CREATE TABLE meta (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
) WITHOUT ROWID;

CREATE TABLE puzzles (
    id          INTEGER PRIMARY KEY,
    outlet      TEXT NOT NULL,              -- 'nyt'
    key         TEXT NOT NULL,              -- unique within the outlet; the date for NYT
    date        TEXT,                       -- YYYY-MM-DD
    weekday     INTEGER,                    -- 0 = Monday ... 6 = Sunday
    width       INTEGER NOT NULL,
    height      INTEGER NOT NULL,
    title       TEXT,
    byline      TEXT,                       -- as published
    editor      TEXT,                       -- cleaned, see editors.toml
    notes       TEXT,
    -- One character per cell, row by row. '.' is a block. A cell whose answer
    -- is not a single A-Z or 0-9 character holds its first such character, or
    -- '?' if it has none; the full answer is in cell_extras.
    grid        TEXT NOT NULL,
    has_rebus   INTEGER NOT NULL,
    has_circles INTEGER NOT NULL,
    has_shading INTEGER NOT NULL,
    has_overlay INTEGER NOT NULL,           -- special graphics we do not store
    UNIQUE (outlet, key)
);

CREATE TABLE constructors (
    id   INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE
);

CREATE TABLE puzzle_constructors (
    puzzle_id      INTEGER NOT NULL REFERENCES puzzles (id) ON DELETE CASCADE,
    position       INTEGER NOT NULL,
    constructor_id INTEGER NOT NULL REFERENCES constructors (id),
    PRIMARY KEY (puzzle_id, position)
) WITHOUT ROWID;

CREATE TABLE clues (
    id        INTEGER PRIMARY KEY,
    text      TEXT NOT NULL,
    -- Published HTML, only where it differs from the plain text, else ''.
    -- Untrusted markup: sanitize before rendering.
    formatted TEXT NOT NULL DEFAULT ''
);

CREATE TABLE answers (
    id          INTEGER PRIMARY KEY,
    answer      TEXT NOT NULL UNIQUE,       -- as published; '?' for a cell with no answer
    letters     TEXT,                       -- A-Z only; NULL if a cell has no answer
    plain       INTEGER NOT NULL,           -- 1 if the published answer is purely A-Z
    uses        INTEGER NOT NULL DEFAULT 0,
    modern_uses INTEGER NOT NULL DEFAULT 0, -- since MODERN_SINCE in db.py
    first_date  TEXT,
    last_date   TEXT,
    mon INTEGER NOT NULL DEFAULT 0,
    tue INTEGER NOT NULL DEFAULT 0,
    wed INTEGER NOT NULL DEFAULT 0,
    thu INTEGER NOT NULL DEFAULT 0,
    fri INTEGER NOT NULL DEFAULT 0,
    sat INTEGER NOT NULL DEFAULT 0,
    sun INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE entries (
    puzzle_id INTEGER NOT NULL REFERENCES puzzles (id) ON DELETE CASCADE,
    seq       INTEGER NOT NULL,             -- order in the published clue list
    direction TEXT NOT NULL,                -- 'A', 'D', or 'X' for an entry that bends
    number    INTEGER,
    start     INTEGER NOT NULL,             -- index of the first cell
    length    INTEGER NOT NULL,             -- in cells, not letters
    cells     TEXT,                         -- JSON list, only for entries that bend
    answer_id INTEGER NOT NULL REFERENCES answers (id),
    clue_id   INTEGER REFERENCES clues (id),
    PRIMARY KEY (puzzle_id, seq)
) WITHOUT ROWID;

CREATE TABLE cell_extras (
    puzzle_id  INTEGER NOT NULL REFERENCES puzzles (id) ON DELETE CASCADE,
    cell       INTEGER NOT NULL,
    answer     TEXT,                        -- full answer when the grid cannot hold it
    alternates TEXT,                        -- JSON list of other accepted answers
    mark       TEXT,                        -- 'circle' or 'shade'
    PRIMARY KEY (puzzle_id, cell)
) WITHOUT ROWID;

CREATE TABLE entry_links (
    puzzle_id INTEGER NOT NULL REFERENCES puzzles (id) ON DELETE CASCADE,
    seq       INTEGER NOT NULL,             -- the entry whose clue refers to another
    to_seq    INTEGER NOT NULL,
    PRIMARY KEY (puzzle_id, seq, to_seq)
) WITHOUT ROWID;

CREATE INDEX puzzles_by_date ON puzzles (date);
CREATE INDEX puzzle_constructors_by_person ON puzzle_constructors (constructor_id);
CREATE INDEX answers_by_letters ON answers (letters);
CREATE INDEX entries_by_answer ON entries (answer_id);
CREATE INDEX entries_by_clue ON entries (clue_id);
