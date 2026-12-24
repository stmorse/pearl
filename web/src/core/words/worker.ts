/// <reference lib="webworker" />

// The word worker: holds every wordlist in memory and scans it on request, so
// searching never makes the page stutter.

import { dispatch } from '../worker/dispatch.ts'
import type { Impl, Request } from '../worker/protocol.ts'
import { WordIndex } from './index.ts'
import { parseStats, parseWordlist } from './parse.ts'
import type { WordMethods } from './protocol.ts'

let index: WordIndex | null = null

function loaded(): WordIndex {
  if (!index) throw new Error('the wordlists are not loaded yet')
  return index
}

async function text(url: string): Promise<string> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`could not load ${new URL(url).pathname} (HTTP ${response.status})`)
  return response.text()
}

const impl: Impl<WordMethods> = {
  async load({ lists, stats }) {
    const [statsText, ...listTexts] = await Promise.all([stats ? text(stats) : null, ...lists.map(text)])
    index = new WordIndex(
      listTexts.map((list) => parseWordlist(list!)),
      statsText === null ? new Map() : parseStats(statsText),
    )
    return index.info
  },
  search: (query) => loaded().search(query),
  lookup: (word) => loaded().lookup(word),
  lookupAll: (all) => all.map((word) => loaded().lookup(word)),
}

self.addEventListener('message', (event: MessageEvent<Request<WordMethods>>) => {
  void dispatch<WordMethods>(event.data, impl).then((response) => self.postMessage(response))
})
