/**
 * Lets parts of the page that ask for the same thing at the same time share one request. Nothing is
 * kept once it has arrived: a note saved while typing does not change the revision, so a kept answer
 * would bring back its older words.
 */
export class SharedRequests {
  readonly #waiting = new Map<string, Promise<unknown>>()

  get<Result>(key: string, load: () => Promise<Result>): Promise<Result> {
    const found = this.#waiting.get(key)
    if (found) return found as Promise<Result>
    const request = load().finally(() => this.#waiting.delete(key))
    this.#waiting.set(key, request)
    return request
  }
}
