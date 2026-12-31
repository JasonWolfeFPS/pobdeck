/** How long an answer that was asked for early waits to be used. */
const KEPT_MS = 5000

/**
 * Lets parts of the page that ask for the same thing at the same time share one request. Nothing is
 * kept once it has arrived: a note saved while typing does not change the revision, so a kept answer
 * would bring back its older words.
 */
export class SharedRequests {
  readonly #waiting = new Map<string, Promise<unknown>>()
  readonly #early = new Map<string, Promise<unknown>>()

  get<Result>(key: string, load: () => Promise<Result>): Promise<Result> {
    const found = this.#waiting.get(key)
    if (found) return found as Promise<Result>
    const early = this.#early.get(key) as Promise<Result> | undefined
    this.#early.delete(key)
    const request = (early ?? load()).finally(() => this.#waiting.delete(key))
    this.#waiting.set(key, request)
    return request
  }

  /**
   * Asks for what a part of the page is about to need, before it is drawn. The answer is kept for a
   * moment, for the first that asks.
   */
  ahead(key: string, load: () => Promise<unknown>) {
    if (this.#waiting.has(key) || this.#early.has(key)) return
    const request = load()
    this.#early.set(key, request)
    const drop = () => setTimeout(() => this.#early.delete(key), KEPT_MS)
    // Whoever wants it hears of a failure.
    request.then(drop, drop)
  }
}
