/**
 * Runs lookups one at a time and skips the ones overtaken by newer input.
 *
 * While a lookup is running, only the most recent request waits behind it, so
 * fast typing never builds up a queue in a worker. A skipped or outdated
 * request resolves to `undefined`.
 */
export class Latest {
  private running = false
  private newest = 0
  private waiting: (() => void) | null = null

  async run<T>(task: () => Promise<T>): Promise<T | undefined> {
    const ticket = ++this.newest
    this.waiting?.()
    this.waiting = null
    if (this.running) {
      await new Promise<void>((resolve) => (this.waiting = resolve))
      if (ticket !== this.newest) return undefined
    }
    this.running = true
    try {
      const result = await task()
      return ticket === this.newest ? result : undefined
    } catch (error) {
      if (ticket === this.newest) throw error
      return undefined
    } finally {
      this.running = false
      const next = this.waiting as (() => void) | null
      this.waiting = null
      next?.()
    }
  }

  /** Forget whatever is running or waiting: its result no longer matters. */
  cancel(): void {
    this.newest++
    this.waiting?.()
    this.waiting = null
  }
}
