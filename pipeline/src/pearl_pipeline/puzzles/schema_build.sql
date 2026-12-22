-- Bookkeeping that exists only in the working database, never in a pack.

CREATE TABLE files (
    path        TEXT PRIMARY KEY,           -- relative to the archive folder
    size        INTEGER NOT NULL,
    mtime_ns    INTEGER NOT NULL,
    sha256      TEXT NOT NULL,
    puzzle_id   INTEGER NOT NULL REFERENCES puzzles (id) ON DELETE CASCADE,
    ingested_at TEXT NOT NULL
) WITHOUT ROWID;

CREATE TABLE anomalies (
    path   TEXT NOT NULL,
    kind   TEXT NOT NULL,
    detail TEXT NOT NULL
);

CREATE INDEX anomalies_by_path ON anomalies (path);
CREATE INDEX files_by_puzzle ON files (puzzle_id);

-- Finds an existing clue on insert. Left out of the pack: it repeats every clue.
CREATE UNIQUE INDEX clues_unique ON clues (text, formatted);
