import sqlite3InitModule, { type Database } from '@sqlite.org/sqlite-wasm'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import versions from '../../../../pipeline/src/pearl_pipeline/puzzles/db.py?raw'
import schema from '../../../../pipeline/src/pearl_pipeline/puzzles/schema.sql?raw'
import { matchExpression } from './match.ts'
import { answerHistory, PACK_SCHEMA_VERSION, readInfo, searchClues } from './queries.ts'
import { Superseded, TabTurn } from './turn.ts'

describe('matchExpression', () => {
  it('requires every word', () => {
    expect(matchExpression('greek  letter')).toBe('"greek" "letter"')
  })
  it('keeps phrases together, even before the closing quote', () => {
    expect(matchExpression('"greek letter" old')).toBe('"greek letter" "old"')
    expect(matchExpression('“greek letter”')).toBe('"greek letter"')
    expect(matchExpression('"greek le')).toBe('"greek le"')
  })
  it('allows a prefix star', () => {
    expect(matchExpression('pengu*')).toBe('"pengu"*')
    expect(matchExpression('"greek let"*')).toBe('"greek let"*')
  })
  it('treats query-language characters as text', () => {
    expect(matchExpression('cats AND -dogs col:x (a')).toBe('"cats" "AND" "-dogs" "col:x" "(a"')
  })
  it('has nothing to look for without letters or digits', () => {
    for (const text of ['', ' ', '___', '"', '*', '"" ?']) expect(matchExpression(text)).toBeNull()
  })
})

// Uses the pipeline's own schema file, so a change there that breaks these
// queries fails here. Every puzzle and clue below is made up.
describe('pack queries', () => {
  let db: Database
  beforeAll(async () => {
    const sqlite3 = await sqlite3InitModule()
    expect(versions).toMatch(new RegExp(`^SCHEMA_VERSION = ${PACK_SCHEMA_VERSION}$`, 'm'))
    db = new sqlite3.oo1.DB(':memory:')
    db.exec(schema)
    db.exec(`
      PRAGMA application_id = 0x5045524C; PRAGMA user_version = ${PACK_SCHEMA_VERSION};
      INSERT INTO meta VALUES ('puzzles','3'), ('first_date','2001-01-01'), ('last_date','2001-01-03');
      INSERT INTO puzzles (id,outlet,key,date,weekday,width,height,grid,has_rebus,has_circles,has_shading,has_overlay) VALUES
        (1,'nyt','a','2001-01-01',0,3,3,'',0,0,0,0), (2,'nyt','b','2001-01-02',1,3,3,'',0,0,0,0), (3,'nyt','c','2001-01-03',2,3,3,'',0,0,0,0);
      INSERT INTO clues (id,text) VALUES (1,'Hot drink from leaves'), (2,'Leafy drink'), (3,'Drink with a bag'), (4,''), (5,'Café drink');
      INSERT INTO clues (id,text,formatted) VALUES (6,'Green or black','<i>Green</i> or black'), (7,'Green or black','');
      INSERT INTO answers (id,answer,letters,plain,uses,modern_uses,first_date,last_date,mon,tue,wed) VALUES
        (1,'TEA','TEA',1,4,4,'2001-01-01','2001-01-03',2,1,1), (2,'LATTE','LATTE',1,1,1,'2001-01-03','2001-01-03',0,0,1),
        (3,'OLIVE','OLIVE',1,2,2,'2001-01-01','2001-01-02',1,1,0);
      INSERT INTO entries (puzzle_id,seq,direction,start,length,answer_id,clue_id) VALUES
        (1,0,'A',0,3,1,1), (1,1,'D',0,3,1,2), (2,0,'A',0,3,1,1), (3,0,'A',0,3,1,4), (3,1,'D',0,5,2,5),
        (1,2,'A',0,5,3,6), (2,1,'A',0,5,3,7);
      CREATE VIRTUAL TABLE clues_fts USING fts5(text, content='clues', content_rowid='id', tokenize='unicode61 remove_diacritics 2');
      INSERT INTO clues_fts (clues_fts) VALUES ('rebuild');
    `)
  })
  const search = (text: string, change = {}) => searchClues(db, { text, minLength: null, maxLength: null, limit: 10, ...change })

  it('reads the pack details', () => {
    expect(readInfo(db)).toEqual({ puzzles: 3, firstDate: '2001-01-01', lastDate: '2001-01-03' })
  })

  it('refuses other files and other formats', () => {
    db.exec('PRAGMA user_version = 99')
    expect(() => readInfo(db)).toThrow('format 99')
    db.exec('PRAGMA application_id = 0')
    expect(() => readInfo(db)).toThrow('not a pearl puzzle pack')
    db.exec(`PRAGMA application_id = 0x5045524C; PRAGMA user_version = ${PACK_SCHEMA_VERSION}`)
  })

  it('groups an answer’s past clues, most repeated first', () => {
    const history = answerHistory(db, 'TEA')!
    expect(history.usage).toMatchObject({ uses: 4, weekdays: [2, 1, 1, 0, 0, 0, 0] })
    expect(history.clues).toEqual([
      { text: 'Hot drink from leaves', dates: ['2001-01-02', '2001-01-01'] },
      { text: '(no clue on record)', dates: ['2001-01-03'] },
      { text: 'Leafy drink', dates: ['2001-01-01'] },
    ])
    expect(answerHistory(db, 'NOPE')).toBeNull()
  })

  it('finds answers by clue words, counting every use', () => {
    expect(search('drink')).toEqual({
      state: 'found',
      total: 2,
      rows: [
        { answer: 'TEA', uses: 3, distinct: 2, clues: [{ text: 'Hot drink from leaves', uses: 2 }, { text: 'Leafy drink', uses: 1 }] },
        { answer: 'LATTE', uses: 1, distinct: 1, clues: [{ text: 'Café drink', uses: 1 }] },
      ],
    })
  })

  it('counts a clue once when it is stored with and without formatting', () => {
    expect(search('green')).toMatchObject({
      total: 1,
      rows: [{ answer: 'OLIVE', uses: 2, distinct: 1, clues: [{ text: 'Green or black', uses: 2 }] }],
    })
  })

  it('understands phrases, prefixes, accents, length limits, and paging', () => {
    expect(search('"hot drink"')).toMatchObject({ total: 1 })
    expect(search('"drink hot"')).toMatchObject({ total: 0, rows: [] })
    expect(search('lea*')).toMatchObject({ rows: [{ answer: 'TEA', uses: 3 }] })
    expect(search('cafe')).toMatchObject({ rows: [{ answer: 'LATTE' }] })
    expect(search('drink', { minLength: 5 })).toMatchObject({ total: 1, rows: [{ answer: 'LATTE' }] })
    expect(search('drink', { limit: 1 })).toMatchObject({ total: 2, rows: { length: 1 } })
    expect(search('  ')).toEqual({ state: 'empty' })
  })
})

describe('TabTurn', () => {
  const open: TabTurn[] = []
  let name: string
  let lost: string[]
  const tab = (label: string, onLost: () => Promise<void> = async () => {}) => {
    const turn = new TabTurn(name, async () => {
      await onLost()
      lost.push(label)
    })
    open.push(turn)
    return turn
  }
  const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
  beforeEach(() => {
    name = `test-${crypto.randomUUID()}`
    lost = []
  })
  afterEach(() => {
    for (const turn of open.splice(0)) turn.close()
  })

  it('passes from the older tab to the newer, and back', async () => {
    const a = tab('a')
    const b = tab('b')
    await a.acquire(1000)
    await pause(2)
    await b.acquire(1000)
    expect(lost).toEqual(['a'])
    await pause(2)
    await a.acquire(1000)
    expect(lost).toEqual(['a', 'b'])
  })

  it('waits for the older tab to finish letting go', async () => {
    const a = tab('a', () => pause(40))
    const b = tab('b')
    await a.acquire(1000)
    await pause(2)
    await b.acquire(1000)
    expect(lost).toEqual(['a'])
  })

  it('gives up its place in line to an even newer tab', async () => {
    const a = tab('a', () => pause(60))
    const b = tab('b')
    const c = tab('c')
    await a.acquire(1000)
    await pause(2)
    const waiting = b.acquire(1000)
    const refused = expect(waiting).rejects.toBeInstanceOf(Superseded)
    await pause(5)
    await c.acquire(1000)
    await refused
    expect(lost).toEqual(['a'])
  })

  it('stops waiting for a tab that never lets go', async () => {
    const a = tab('a', () => new Promise(() => {}))
    const b = tab('b')
    await a.acquire(1000)
    await pause(2)
    await expect(b.acquire(30)).rejects.toThrow('not responding')
  })
})
