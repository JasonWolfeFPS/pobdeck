/** Enough for a slow connection to be kept busy, without holding up the rest of the page. */
const AT_ONCE = 6

/**
 * Does something with each of these, a few at a time, and gives the results in their order. If one
 * fails, no more are started, and those under way finish before the failure is passed on.
 */
export async function together<Item, Result>(
  items: readonly Item[],
  run: (item: Item, index: number) => Promise<Result>,
  atOnce = AT_ONCE,
): Promise<Result[]> {
  const results: Result[] = []
  const failures: unknown[] = []
  let next = 0
  const work = async () => {
    while (next < items.length && failures.length === 0) {
      const index = next++
      try {
        results[index] = await run(items[index]!, index)
      } catch (error) {
        failures.push(error)
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(atOnce, items.length) }, work))
  if (failures.length > 0) throw failures[0]
  return results
}
