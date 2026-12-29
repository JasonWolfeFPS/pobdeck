/** The pages of the modules, in the order they have until the owner chooses another. */
export const PAGES = ['calendar', 'tasks', 'notes', 'habits', 'tracker', 'images'] as const
export type PageName = (typeof PAGES)[number]

/** The modules that the owner can turn off, by the names of their folders. */
export const SWITCHES = [...PAGES, 'live', 'room'] as const
export type ModuleName = (typeof SWITCHES)[number]

export interface PageChoice {
  page: PageName
  /** False if it is left out of the side bar. It can still be opened. */
  shown: boolean
}

const isPage = (name: string): name is PageName => (PAGES as readonly string[]).includes(name)

/** Those chosen first, in that order, then the others as they were. */
export function arrangeDashboards<Item extends { id: string }>(
  items: readonly Item[],
  order: readonly string[],
): Item[] {
  const place = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length)
  return items.toSorted((a, b) => place(a.id) - place(b.id))
}

/** Every page once: those chosen first, then the others. Pages that no longer exist are left out. */
export function arrangePages(chosen: readonly { page: string; shown: boolean }[]): PageChoice[] {
  const pages = new Map<PageName, boolean>()
  for (const { page, shown } of chosen) if (isPage(page) && !pages.has(page)) pages.set(page, shown)
  for (const page of PAGES) if (!pages.has(page)) pages.set(page, true)
  return [...pages].map(([page, shown]) => ({ page, shown }))
}

/** Places that every deck has. They cannot be left out, or there would be no way back from that. */
export const SYSTEM_PLACES = ['history', 'settings'] as const

/** The id of a place that was added starts with this, so none can be taken for a page. */
export const PLACE_ID = 'place-'

interface SavedPlace {
  id: string
  page: string
  /** Without one it has the name of the page. The same goes for the icon. */
  name?: string | undefined
  icon?: string | undefined
  shown: boolean
  /** What it shows, as the module of its page says. Empty for all there is. */
  settings: Record<string, unknown>
}

/**
 * A module's page as a place in the side bar. The usual one has the page's name as its id, and
 * shows everything. Others can be added that show a part, such as one tag of the notes.
 */
export interface PagePlace extends SavedPlace {
  page: PageName
}

/** Every page once, then the places that were added. `pages` says which of the first are shown. */
export function arrangePagePlaces(
  pages: readonly { page: string; shown: boolean }[],
  saved: readonly SavedPlace[],
): PagePlace[] {
  const usual = arrangePages(pages).map(({ page, shown }) => {
    const { name, icon } = saved.find(({ id }) => id === page) ?? {}
    return { id: page, page, ...(name && { name }), ...(icon && { icon }), shown, settings: {} }
  })
  const added = saved.flatMap((place) =>
    place.id.startsWith(PLACE_ID) && isPage(place.page) ? [{ ...place, page: place.page }] : [],
  )
  return [...usual, ...added]
}

/**
 * The ids of every place, in the order of the side bar. `order` has those that were placed. Any
 * other follows the last of its kind, so a new dashboard is beside the other dashboards.
 */
export function orderPlaces(
  order: readonly string[],
  dashboards: readonly string[],
  pages: readonly string[],
): string[] {
  const all = [...new Set(order)]
  const add = (group: readonly string[], otherwise: number) => {
    for (const id of group) {
      if (all.includes(id)) continue
      const last = Math.max(...group.map((other) => all.indexOf(other)))
      all.splice(last < 0 ? otherwise : last + 1, 0, id)
    }
  }
  add(dashboards, 0)
  const system = all.findIndex((id) => (SYSTEM_PLACES as readonly string[]).includes(id))
  add(pages, system < 0 ? all.length : system)
  add(SYSTEM_PLACES, all.length)
  return all
}

/**
 * Puts one kind of place in a new order and leaves those between them where they are. For the two
 * settings from before all places had one order.
 */
export function reorderWithin(order: readonly string[], group: readonly string[]): string[] {
  const members = new Set(group)
  const end = order.findLastIndex((id) => members.has(id)) + 1
  // With none of them placed yet, `orderPlaces` places them all.
  if (end === 0) return [...order]
  const next = [...members]
  const start = order.slice(0, end).map((id) => (members.has(id) ? next.shift()! : id))
  return [...start, ...next, ...order.slice(end)]
}
