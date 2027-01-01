import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DeckLoader,
  touchedSince,
  type LoaderOverview,
  type LoaderSettings,
} from '../src/app/deck-loader.js'
import { FIRST, nextRevisions, revisionFor } from '../src/app/revisions.js'
import { SharedRequests } from '../src/app/shared-requests.js'
import { modules } from '../src/worker/registry.js'
import { ok } from './helpers.js'

const SETTINGS: LoaderSettings = {
  language: 'en',
  timeZone: 'UTC',
  dayStart: 0,
}

function makeOverview(overrides: Partial<LoaderOverview> = {}): LoaderOverview {
  return {
    examples: 'none',
    settings: SETTINGS,
    activityIds: ['act-1'],
    touched: {},
    ...overrides,
  }
}

describe('page_overview', () => {
  it('says which changes it includes, and agents are not given it', async () => {
    await ok('notes_add', { text: 'Hello' })
    const newest = await ok<{ ids: string[] }>('activity_newest', {})
    expect(newest.ids.length).toBeGreaterThan(0)
    const page = await ok<{ activityIds: string[] }>('page_overview', {})
    expect(page.activityIds).toEqual(newest.ids)
    expect(await ok('deck_overview', {})).not.toHaveProperty('activityIds')
  })
})

describe('what a change makes the page ask for again', () => {
  interface Newest {
    activityIds: string[]
    touched: Record<string, string[]>
  }
  const newest = () => ok<Newest>('page_overview', {})

  /** The modules that a change touched, or null for everything. */
  async function touchedBy(change: () => Promise<unknown>) {
    const seen = new Set((await newest()).activityIds)
    await change()
    const touched = touchedSince(seen, await newest())
    return touched && [...touched].sort()
  }

  it('is only what the change was to', async () => {
    const { note } = await ok<{ note: { id: string; version: number } }>('notes_add', { text: 'a' })
    let task = { id: '', version: 0 }
    expect(
      await touchedBy(async () => {
        task = (await ok<{ tasks: (typeof task)[] }>('tasks_add', { tasks: [{ title: 'b' }] }))
          .tasks[0]!
      }),
    ).toEqual(['tasks'])
    expect(
      await touchedBy(() =>
        ok('widgets_add', { widgets: [{ type: 'text', settings: { text: 'Hello' } }] }),
      ),
    ).toEqual([])
    expect(
      await touchedBy(async () => {
        await ok('notes_update', { ...note, text: 'c' })
        await ok('tasks_delete', { tasks: [task] })
      }),
    ).toEqual(['notes', 'tasks'])
    const { activityIds } = await newest()
    expect(await touchedBy(() => ok('undo', { activityId: activityIds[0] }))).toEqual(['tasks'])
  })

  it('is everything when it could be anything', async () => {
    await ok('notes_add', { text: 'a' })
    const { settings } = await ok<{ settings: { version: number } }>('deck_overview', {})
    expect(
      await touchedBy(() =>
        ok('settings_update', { version: settings.version, timeZone: 'Asia/Tokyo' }),
      ),
    ).toBeNull()
    const { tasks } = await ok<{ tasks: { id: string; version: number }[] }>('tasks_add', {
      tasks: [{ title: 'b' }],
    })
    await ok('tasks_delete', { tasks: [{ id: tasks[0]!.id, version: tasks[0]!.version }] })
    expect(
      await touchedBy(() => ok('trash_erase', { items: [{ type: 'task', id: tasks[0]!.id }] })),
    ).toBeNull()
    // Nothing is logged, but something asked.
    expect(await touchedBy(async () => {})).toBeNull()
    // More than are listed.
    expect(
      await touchedBy(async () => {
        for (let i = 0; i < 11; i++) await ok('notes_add', { text: `${i}` })
      }),
    ).toBeNull()
  })

  it('is everything the first time, and if only a module’s marker is left from before', () => {
    const now = { activityIds: ['b', 'calendar: 1'], touched: { b: ['notes'], 'calendar: 1': [] } }
    expect(touchedSince(null, now)).toBeNull()
    expect(touchedSince(new Set(['a', 'calendar: 1']), now)).toBeNull()
    expect(touchedSince(new Set(['b', 'calendar: 0']), now)).toEqual(new Set())
  })

  it('asks again for the commands of those modules, and for those that read everything', () => {
    const before = nextRevisions(FIRST, null)
    const after = nextRevisions(before, new Set(['tasks']))
    const asksAgain = (name: string) => revisionFor(name, before) !== revisionFor(name, after)
    expect(['tasks_list', 'tasks_due_count', 'search', 'activity_list'].every(asksAgain)).toBe(true)
    expect(['notes_list', 'habits_list', 'widget_types'].some(asksAgain)).toBe(false)
    const later = nextRevisions(after, null)
    expect(revisionFor('notes_list', later)).not.toBe(revisionFor('notes_list', after))
    expect(revisionFor('tasks_list', later)).not.toBe(revisionFor('tasks_list', after))
  })

  it('knows every module that has something to list', () => {
    const after = nextRevisions(FIRST, new Set(['x']))
    const own = modules.filter(({ recordTypes }) => recordTypes?.length).map(({ name }) => name)
    expect(own.filter((name) => revisionFor(`${name}_list`, after) !== 0)).toEqual([])
  })
})

describe('DeckLoader boot, refresh, and background checks', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('cold boot fetches page_overview first with no activity_newest preflight and seeds seen for unchanged polls', async () => {
    const calls: string[] = []
    let revisions = 0
    const todays: string[] = []
    const loader = new DeckLoader<LoaderOverview>({
      runCommand: async <Result>(name: string) => {
        calls.push(name)
        if (name === 'page_overview') return makeOverview({ activityIds: ['a1', 'a2'] }) as Result
        if (name === 'activity_newest') return { ids: ['a1', 'a2'] } as Result
        throw new Error(`unexpected command ${name}`)
      },
      applyLanguage: async () => {},
      fillNewDeck: async () => false,
      applyOverview: async () => {},
      bumpRevision: () => {
        revisions++
      },
      onToday: (day) => todays.push(day),
      onSuccess: () => {},
      onError: () => {},
      isOwn: () => false,
      isQuiet: () => false,
      now: () => Date.UTC(2026, 5, 15, 12, 0, 0),
    })

    // Cold boot via refresh()
    await loader.refresh()
    expect(calls).toEqual(['page_overview'])
    expect(revisions).toBe(1)
    expect(todays).toEqual(['2026-06-15'])

    // Subsequent unchanged background check calls activity_newest and skips page_overview
    await loader.check()
    expect(calls).toEqual(['page_overview', 'activity_newest'])
    expect(revisions).toBe(1)
  })

  it('forced refresh() after a write calls page_overview directly without activity_newest', async () => {
    const calls: string[] = []
    let revisions = 0
    let step = 1
    const loader = new DeckLoader<LoaderOverview>({
      runCommand: async <Result>(name: string) => {
        calls.push(name)
        if (name === 'page_overview')
          return makeOverview({ activityIds: [`act-${step}`] }) as Result
        if (name === 'activity_newest') return { ids: [`act-${step}`] } as Result
        throw new Error(`unexpected command ${name}`)
      },
      applyLanguage: async () => {},
      fillNewDeck: async () => false,
      applyOverview: async () => {},
      bumpRevision: () => {
        revisions++
      },
      onToday: () => {},
      onSuccess: () => {},
      onError: () => {},
      isOwn: () => false,
      isQuiet: () => false,
    })

    await loader.refresh()
    step = 2
    await loader.refresh()
    expect(calls).toEqual(['page_overview', 'page_overview'])
    expect(revisions).toBe(2)

    // Next unchanged poll sees act-2 already in seen
    await loader.check()
    expect(calls).toEqual(['page_overview', 'page_overview', 'activity_newest'])
    expect(revisions).toBe(2)
  })

  it('preserves examples seeding, isOwn quiet-window suppression, error recovery, and today rollover', async () => {
    const calls: string[] = []
    let revisions = 0
    let currentTime = Date.UTC(2026, 5, 15, 23, 59, 0)
    let quiet = false
    let failNext = false
    let overviewCalls = 0
    let currentIds = ['seed-1']
    const ownIds = new Set(['own-1'])
    const todays: string[] = []
    const errors: unknown[] = []

    const loader = new DeckLoader<LoaderOverview>({
      runCommand: async <Result>(name: string) => {
        calls.push(name)
        if (failNext) {
          failNext = false
          throw new Error('offline')
        }
        if (name === 'page_overview') {
          overviewCalls++
          if (overviewCalls === 1) {
            return makeOverview({ examples: 'waiting', activityIds: [] }) as Result
          }
          return makeOverview({ examples: 'here', activityIds: [...currentIds] }) as Result
        }
        if (name === 'activity_newest') {
          return { ids: [...currentIds] } as Result
        }
        throw new Error(`unexpected command ${name}`)
      },
      applyLanguage: async () => {},
      fillNewDeck: async () => true,
      applyOverview: async () => {},
      bumpRevision: () => {
        revisions++
      },
      onToday: (day) => todays.push(day),
      onSuccess: () => {},
      onError: (err) => errors.push(err),
      isOwn: (id) => ownIds.has(id),
      isQuiet: () => quiet,
      now: () => currentTime,
    })

    // Cold boot with examples === 'waiting' seeds examples and refetches page_overview
    await loader.refresh()
    expect(calls).toEqual(['page_overview', 'page_overview'])
    expect(revisions).toBe(1)

    // Own quiet save does not refetch page_overview while not quiet
    currentIds = ['own-1', 'seed-1']
    await loader.check()
    expect(calls).toEqual(['page_overview', 'page_overview', 'activity_newest'])
    expect(revisions).toBe(1)

    // Once quiet, background check catches up with page_overview
    quiet = true
    await loader.check()
    expect(calls).toEqual([
      'page_overview',
      'page_overview',
      'activity_newest',
      'activity_newest',
      'page_overview',
    ])
    expect(revisions).toBe(2)

    // Transient error sets failed; next unchanged check recovers and bumps revision
    failNext = true
    await loader.check()
    expect(errors).toHaveLength(1)
    expect(revisions).toBe(2)

    // Next day rollover + recovery on unchanged check
    currentTime = Date.UTC(2026, 5, 16, 0, 1, 0)
    await loader.check()
    expect(revisions).toBe(3)
    expect(todays.at(-1)).toBe('2026-06-16')
  })
})

describe('DeckLoader when much is asked for at once', () => {
  /** Each command waits until it is let go. */
  function slowLoader() {
    const calls: string[] = []
    const letGo: (() => void)[] = []
    const loader = new DeckLoader<LoaderOverview>({
      runCommand: async <Result>(name: string) => {
        calls.push(name)
        await new Promise<void>((resolve) => letGo.push(resolve))
        return (name === 'page_overview' ? makeOverview() : { ids: ['act-1'] }) as Result
      },
      applyLanguage: async () => {},
      fillNewDeck: async () => false,
      applyOverview: async () => {},
      bumpRevision: () => {},
      onToday: () => {},
      onSuccess: () => {},
      onError: () => {},
      isOwn: () => false,
      isQuiet: () => false,
    })
    return { calls, letGo, loader }
  }

  it('shares one load after the running one, which each change waits for', async () => {
    const { calls, letGo, loader } = slowLoader()
    const first = loader.refresh()
    const finished: string[] = []
    const later = ['a', 'b', 'c'].map((name) => loader.refresh().then(() => finished.push(name)))
    expect(calls).toEqual(['page_overview'])
    letGo[0]!()
    await first
    // The running one may be older than what they changed.
    expect(finished).toEqual([])
    expect(loader.isLoading).toBe(true)
    await vi.waitFor(() => expect(calls).toHaveLength(2))
    letGo[1]!()
    await Promise.all(later)
    expect(calls).toEqual(['page_overview', 'page_overview'])
    expect(loader.isLoading).toBe(false)
  })

  it('reads the deck if a check that is waiting is joined by a change', async () => {
    const { calls, letGo, loader } = slowLoader()
    const first = loader.refresh()
    const rest = Promise.all([loader.check(), loader.refresh()])
    letGo[0]!()
    await first
    await vi.waitFor(() => expect(calls).toHaveLength(2))
    letGo[1]!()
    await rest
    expect(calls).toEqual(['page_overview', 'page_overview'])
  })

  it('never runs two at once, though one is asked for as another ends', async () => {
    const { calls, letGo, loader } = slowLoader()
    const again = loader.refresh().then(() => loader.refresh())
    const waiting = loader.refresh()
    letGo[0]!()
    await vi.waitFor(() => expect(calls).toHaveLength(2))
    letGo[1]!()
    await Promise.all([again, waiting])
    expect(calls).toHaveLength(2)
  })
})

describe('SharedRequests', () => {
  it('shares a request that is on its way, and keeps nothing once it has arrived', async () => {
    const requests = new SharedRequests()
    let calls = 0
    const load = async () => ++calls
    const [first, second] = [requests.get('notes', load), requests.get('notes', load)]
    expect(await requests.get('tasks', load)).toBe(2)
    expect([await first, await second]).toEqual([1, 1])
    // A note saved while typing changes what this would say, without a new revision.
    expect(await requests.get('notes', load)).toBe(3)
  })

  it('keeps an answer that was asked for early for the first that wants it, then lets it go', async () => {
    vi.useFakeTimers()
    const requests = new SharedRequests()
    let calls = 0
    const load = async () => ++calls
    requests.ahead('notes', load)
    requests.ahead('notes', load)
    await vi.advanceTimersByTimeAsync(100)
    expect(await requests.get('notes', load)).toBe(1)
    expect(await requests.get('notes', load)).toBe(2)
    requests.ahead('notes', load)
    await vi.advanceTimersByTimeAsync(6000)
    expect(await requests.get('notes', load)).toBe(4)
    requests.ahead('tasks', () => Promise.reject(new Error('Offline')))
    await expect(requests.get('tasks', load)).rejects.toThrow('Offline')
  })

  it('keeps the last answer of a command that says to, but not a failure', async () => {
    const requests = new SharedRequests()
    let calls = 0
    const load = async () => ++calls
    await expect(
      requests.get('a', () => Promise.reject(new Error('Offline')), true),
    ).rejects.toThrow()
    expect([await requests.get('a', load, true), await requests.get('a', load, true)]).toEqual([
      1, 1,
    ])
    expect(await requests.get('b', load, true)).toBe(2)
    expect(await requests.get('a', load, true)).toBe(3)
  })

  it('asks again after a failure', async () => {
    const requests = new SharedRequests()
    const failed = requests.get('notes', () => Promise.reject(new Error('Offline')))
    await expect(failed).rejects.toThrow('Offline')
    expect(await requests.get('notes', async () => 'here')).toBe('here')
  })
})
