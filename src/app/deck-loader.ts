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
  activityIds?: string[]
}

export interface DeckLoaderDeps<TOverview extends LoaderOverview> {
  runCommand: <Result>(name: string) => Promise<Result>
  applyLanguage: (language: LanguageSetting) => Promise<void>
  fillNewDeck: () => Promise<boolean>
  applyOverview: (overview: TOverview) => Promise<void>
  bumpRevision: () => void
  onToday: (today: string) => void
  onSuccess: () => void
  onError: (error: unknown) => void
  isOwn: (activityId: string) => boolean
  isQuiet: () => boolean
  now?: () => number
}

/**
 * Coordinates serialized deck loads: forced loads (cold boot and write refreshes) fetch
 * `deck_overview` directly, while background checks poll `activity_newest` first.
 */
export class DeckLoader<TOverview extends LoaderOverview> {
  /** The newest changes when the deck was last read. Null before the first time. */
  seen: Set<string> | null = null
  /** Something typed here has been saved since. */
  behind = false
  failed = false
  waiting = 0
  /** When somebody last used the page, or something on the deck changed. */
  busyAt: number
  askedAt = 0

  private settings: LoaderSettings | null = null
  private loading: Promise<void> = Promise.resolve()
  private readonly now: () => number

  constructor(private readonly deps: DeckLoaderDeps<TOverview>) {
    this.now = deps.now ?? (() => Date.now())
    this.busyAt = this.now()
  }

  private async load(force: boolean) {
    this.askedAt = this.now()
    try {
      let shouldRead = force || this.seen === null
      let checkedIds: string[] | null = null
      if (!shouldRead) {
        // Every change is logged, so if there are no new entries then nothing has changed.
        const { ids } = await this.deps.runCommand<{ ids: string[] }>('activity_newest')
        checkedIds = ids
        const fresh = ids.filter((id) => !this.seen?.has(id))
        if (fresh.some(this.deps.isOwn)) this.behind = true
        shouldRead = !fresh.every(this.deps.isOwn) || (this.behind && this.deps.isQuiet())
      }
      if (shouldRead) {
        let overview = await this.deps.runCommand<TOverview>('deck_overview')
        if (overview.examples === 'waiting') {
          await this.deps.applyLanguage(overview.settings.language)
          if (await this.deps.fillNewDeck()) {
            overview = await this.deps.runCommand<TOverview>('deck_overview')
          }
        }
        // More often follows, such as while an agent builds a dashboard.
        this.busyAt = this.now()
        this.seen = new Set(overview.activityIds ?? checkedIds ?? [])
        this.behind = false
        this.settings = overview.settings
        await this.deps.applyOverview(overview)
        this.deps.bumpRevision()
      } else if (this.failed) {
        // What each part of the page asked for meanwhile failed too.
        this.deps.bumpRevision()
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

  // One load at a time, so an older answer cannot replace a newer one.
  private enqueue(force: boolean) {
    this.waiting++
    this.loading = this.loading
      .then(() => this.load(force))
      .finally(() => {
        this.waiting--
      })
    return this.loading
  }

  /** Forces a direct `deck_overview` load (cold boot and write handlers). */
  refresh = () => this.enqueue(true)

  /** Checks `activity_newest` first (interval polling and visibility changes). */
  check = () => this.enqueue(false)

  markBusy = () => {
    this.busyAt = this.now()
  }
}
