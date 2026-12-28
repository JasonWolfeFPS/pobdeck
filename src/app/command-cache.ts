interface CacheEntry {
  promise: Promise<unknown>
}

/**
 * Deduplicates identical read command requests within the same (revision, today) epoch.
 * Evicts prior entries when revision or today changes, and clears failed entries so retries work.
 */
export class CommandCache {
  private epoch: string | null = null
  private entries = new Map<string, CacheEntry>()

  get<Result>(
    revision: number,
    today: string,
    name: string,
    body: string,
    load: () => Promise<Result>,
  ): Promise<Result> {
    const nextEpoch = `${revision}\0${today}`
    if (this.epoch !== nextEpoch) {
      this.entries.clear()
      this.epoch = nextEpoch
    }
    const key = `${name}\0${body}`
    const existing = this.entries.get(key)
    if (existing) return existing.promise as Promise<Result>
    const promise = load()
    const entry: CacheEntry = { promise }
    this.entries.set(key, entry)
    promise.then(
      () => {},
      () => {
        if (this.entries.get(key) === entry) this.entries.delete(key)
      },
    )
    return promise
  }

  clear() {
    this.entries.clear()
    this.epoch = null
  }
}

export const commandCache = new CommandCache()
