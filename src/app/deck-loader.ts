import { todayIn } from '../shared/dates.js'
import type { LanguageSetting } from '../shared/language.js'

export interface LoaderSettings {
  language: LanguageSetting
  timeZone: string
  dayStart: number
}

export interface LoaderOverview {
  examples: 'waiting' | 'here' | 'none'
  settings: LoaderSettings
  activityIds: string[]
  /** By id, the modules it changed. One that is not here could have changed anything. */
  touched: Record<string, string[]>
}

export interface DeckLoaderDeps<TOverview extends LoaderOverview> {
  runCommand: <Result>(name: string) => Promise<Result>
  applyLanguage: (language: LanguageSetting) => Promise<void>
  fillNewDeck: () => Promise<boolean>
  applyOverview: (overview: TOverview) => Promise<void>
  /** Given the modules that have changed, or null if anything could have. */
  bumpRevision: (touched: Set<string> | null) => void
  onToday: (today: string) => void
  onSuccess: () => void
  onError: (error: unknown) => void
  isOwn: (activityId: string) => boolean
  isQuiet: () => boolean
  now?: () => number
}

/** The modules changed since these entries were the newest, or null if anything could have been. */
export function touchedSince(
  seen: ReadonlySet<string> | null,
  { activityIds, touched }: Pick<LoaderOverview, 'activityIds' | 'touched'>,
): Set<string> | null {
  const fresh = activityIds.filter((id) => !seen?.has(id))
  // Only the newest are listed. Without one from before, there can be others between them. A
  // module's own marker is always listed, so that says nothing.
  const reachesBack = activityIds.some((id) => seen?.has(id) && !id.includes(': '))
  // With nothing new, something asked for everything again, perhaps for what is not logged.
  if (!reachesBack || fresh.length === 0) return null
  const all = new Set<string>()
  for (const id of fresh) {
    if (!touched[id]) return null
    for (const name of touched[id]) all.add(name)
  }
  return all
}

/**
 * Coordinates serialized deck loads: forced loads (cold boot and write refreshes) fetch
 * `page_overview` directly, while background checks poll `activity_newest` first.
 */
export class DeckLoader<TOverview extends LoaderOverview> {
  /** The newest changes when the deck was last read. Null before the first time. */
  seen: Set<string> | null = null
  /** Something typed here has been saved since. */
  behind = false
  failed = false
  /** When somebody last used the page, or something on the deck changed. */
  busyAt: number
  askedAt = 0

  private settings: LoaderSettings | null = null
  private running: Promise<void> | null = null
  /** The load that starts after the running one. Everything asked for meanwhile shares it. */
  private next: { force: boolean; done: Promise<void> } | null = null
  private readonly now: () => number

  constructor(private readonly deps: DeckLoaderDeps<TOverview>) {
    this.now = deps.now ?? (() => Date.now())
    this.busyAt = this.now()
  }

  private async load(force: boolean) {
    this.askedAt = this.now()
    try {
      let shouldRead = force || this.seen === null
      if (!shouldRead) {
        // Every change is logged, so if there are no new entries then nothing has changed.
        const { ids } = await this.deps.runCommand<{ ids: string[] }>('activity_newest')
        const fresh = ids.filter((id) => !this.seen?.has(id))
        if (fresh.some(this.deps.isOwn)) this.behind = true
        shouldRead = !fresh.every(this.deps.isOwn) || (this.behind && this.deps.isQuiet())
      }
      if (shouldRead) {
        let overview = await this.deps.runCommand<TOverview>('page_overview')
        if (overview.examples === 'waiting') {
          await this.deps.applyLanguage(overview.settings.language)
          if (await this.deps.fillNewDeck()) {
            overview = await this.deps.runCommand<TOverview>('page_overview')
          }
        }
        // More often follows, such as while an agent builds a dashboard.
        this.busyAt = this.now()
        // What was asked for while it failed may have failed too.
        const touched = this.failed ? null : touchedSince(this.seen, overview)
        this.seen = new Set(overview.activityIds)
        this.behind = false
        this.settings = overview.settings
        await this.deps.applyOverview(overview)
        this.deps.bumpRevision(touched)
      } else if (this.failed) {
        // What each part of the page asked for meanwhile failed too.
        this.deps.bumpRevision(null)
      }
      this.failed = false
      // A new day changes what is due, though nobody has changed anything.
      if (this.settings) this.deps.onToday(todayIn(this.settings, new Date(this.now())))
      this.deps.onSuccess()
    } catch (error) {
      this.failed = true
      this.deps.onError(error)
    }
  }

  /** Whether a load is running, or about to. */
  get isLoading() {
    return this.running !== null || this.next !== null
  }

  // One load at a time, so an older answer cannot replace a newer one.
  private enqueue(force: boolean): Promise<void> {
    if (this.next) {
      this.next.force ||= force
      return this.next.done
    }
    if (!this.running) return this.start(force)
    // The running one may have read the deck before the change that this is for.
    const done = this.running.then(() => {
      const wanted = this.next!.force
      this.next = null
      return this.start(wanted)
    })
    this.next = { force, done }
    return done
  }

  private start(force: boolean): Promise<void> {
    this.running = this.load(force).finally(() => {
      this.running = null
    })
    return this.running
  }

  /** Forces a direct `page_overview` load (cold boot and write handlers). */
  refresh = () => this.enqueue(true)

  /** Checks `activity_newest` first (interval polling and visibility changes). */
  check = () => this.enqueue(false)

  markBusy = () => {
    this.busyAt = this.now()
  }
}
