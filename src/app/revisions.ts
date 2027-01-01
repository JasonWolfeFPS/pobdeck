/** Counts that go up with changes, so that each part of the page asks again only for its own. */
export interface Revisions {
  /** Goes up whenever anything in the deck changes. */
  any: number
  /** The last one that could have changed every module. */
  all: number
  /** The last one that changed each module, by its name. */
  modules: Record<string, number>
}

export const FIRST: Revisions = { any: 0, all: 0, modules: {} }

/** `touched` has the modules that changed, or is null if anything could have. */
export function nextRevisions(before: Revisions, touched: ReadonlySet<string> | null): Revisions {
  const any = before.any + 1
  if (!touched) return { any, all: any, modules: {} }
  const changed = Object.fromEntries([...touched].map((name) => [name, any]))
  return { ...before, any, modules: { ...before.modules, ...changed } }
}

/** Commands that read only the records of the module they are named after, and the settings. */
const MODULES = new Set(['calendar', 'habits', 'images', 'live', 'notes', 'tasks', 'tracker'])

/** Its long answer depends only on which modules are on, so the page keeps it. */
export const WIDGET_TYPES = 'widget_types'

/** Changes when what a command reads could have. Most others, such as search, read everything. */
export function revisionFor(command: string, { any, all, modules }: Revisions): number {
  if (command === WIDGET_TYPES) return all
  const name = command.split('_')[0]!
  return MODULES.has(name) ? Math.max(all, modules[name] ?? 0) : any
}
