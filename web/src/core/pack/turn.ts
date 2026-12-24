// Which tab gets to use the puzzle pack.
//
// Browser storage lets only one tab open the pack at a time. The rule here is
// that the newest request wins: a tab that wants the pack says so on a
// channel, whichever tab has it lets go, and a lock makes sure the two never
// overlap. If a tab closes or crashes, the browser frees its lock.

type Claim = { at: number; id: string }

const newer = (a: Claim, b: Claim) => a.at > b.at || (a.at === b.at && a.id > b.id)

/** The wait ended because an even newer tab asked for the pack. */
export class Superseded extends Error {}

export class TabTurn {
  private readonly name: string
  private readonly channel: BroadcastChannel
  private readonly onLost: () => Promise<void>
  private claim: Claim | null = null
  private abortWait: AbortController | null = null
  private releaseLock: (() => void) | null = null

  /** `onLost` runs when another tab asks; the lock is let go once it finishes. */
  constructor(name: string, onLost: () => Promise<void>) {
    this.name = name
    this.onLost = onLost
    this.channel = new BroadcastChannel(name)
    this.channel.onmessage = (event: MessageEvent<Claim>) => void this.heard(event.data)
  }

  /** Ask for the turn, and wait until it is ours. */
  async acquire(timeoutMs: number): Promise<void> {
    if (this.releaseLock) return
    this.claim = { at: Date.now(), id: crypto.randomUUID() }
    const abort = new AbortController()
    this.abortWait = abort
    const timer = setTimeout(
      () => abort.abort(new Error('another tab is holding the puzzle pack and not responding; close it and try again')),
      timeoutMs,
    )
    this.channel.postMessage(this.claim)
    try {
      await new Promise<void>((granted, refused) => {
        navigator.locks
          .request(this.name, { signal: abort.signal }, () => {
            granted()
            return new Promise<void>((release) => (this.releaseLock = release))
          })
          .catch(refused)
      })
    } finally {
      clearTimeout(timer)
      this.abortWait = null
    }
  }

  release(): void {
    this.claim = null
    this.releaseLock?.()
    this.releaseLock = null
  }

  close(): void {
    this.release()
    this.channel.close()
  }

  private async heard(other: Claim): Promise<void> {
    if (!this.claim || newer(this.claim, other)) return
    if (this.abortWait) {
      this.claim = null
      this.abortWait.abort(new Superseded('another tab asked for the puzzle pack'))
    } else if (this.releaseLock) {
      this.claim = null
      await this.onLost()
      this.release()
    }
  }
}
