import { FileProblem, type ReadFile } from './read.ts'
import { readIpuz } from './readIpuz.ts'
import { isPuz, readPuz } from './readPuz.ts'

export type Import = ({ ok: true } & ReadFile) | { ok: false; reason: string }

/** Read a crossword file, going by what is in it rather than by its name. */
export function importPuzzle(bytes: Uint8Array): Import {
  try {
    // In this order: a .puz file opens with a checksum, which can be any two
    // characters, even the `{` that starts an .ipuz file.
    if (isPuz(bytes)) return { ok: true, ...readPuz(bytes) }
    const text = new TextDecoder().decode(bytes).trimStart()
    if (/^(ipuz\s*\(|\{)/.test(text)) return { ok: true, ...readIpuz(text) }
    return { ok: false, reason: 'This is not a .puz or .ipuz file.' }
  } catch (error) {
    if (error instanceof FileProblem) return { ok: false, reason: error.message }
    return { ok: false, reason: 'pearl could not read this file.' }
  }
}
