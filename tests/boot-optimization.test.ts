import { afterEach, describe, expect, it, vi } from 'vitest'
import { CommandCache } from '../src/app/command-cache.js'
import { DeckLoader, type LoaderOverview, type LoaderSettings } from '../src/app/deck-loader.js'
import { taskCountsFrom, tasksBadgeFrom } from '../src/modules/tasks/counts.js'
import { trackerBadgeFrom } from '../src/modules/tracker/counts.js'
import { commands, executeCommand } from '../src/worker/commands/index.js'
import { ok, testEnv } from './helpers.js'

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
    ...overrides,
  }
}

describe('worker deck_overview activityIds', () => {
  it('includes activityIds matching activity_newest for owner loads and strips them for agents', async () => {
    await ok('notes_add', { text: 'Hello' })
    const newest = await ok<{ ids: string[] }>('activity_newest', {})
    const ownerOverview = await ok<Record<string, unknown>>('deck_overview', {})
    expect(ownerOverview.activityIds).toEqual(newest.ids)
    expect((ownerOverview.activityIds as string[]).length).toBeGreaterThan(0)

    // MCP agent call omits activityIds
    const cmd = commands.find(({ name }) => name === 'deck_overview')!
    const agentRaw = await executeCommand(cmd, {}, {
      db: testEnv.DB,
      actor: { subject: 's', name: 'agent', via: 'mcp', client: 'test' },
    })
    const agentOverview = cmd.forAgents!(agentRaw)
    expect('activityIds' in agentRaw).toBe(false)
    expect('activityIds' in agentOverview).toBe(false)

    // forAgents explicitly strips activityIds even from an owner-fetched payload
    const stripped = cmd.forAgents!(ownerOverview)
    expect('activityIds' in stripped).toBe(false)
  })
})

describe('DeckLoader boot, refresh, and background checks', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('cold boot fetches deck_overview first with no activity_newest preflight and seeds seen for unchanged polls', async () => {
    const calls: string[] = []
    let revisions = 0
    const todays: string[] = []
    const loader = new DeckLoader<LoaderOverview>({
      runCommand: async <Result>(name: string) => {
        calls.push(name)
        if (name === 'deck_overview') return makeOverview({ activityIds: ['a1', 'a2'] }) as Result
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
    expect(calls).toEqual(['deck_overview'])
    expect(revisions).toBe(1)
    expect(todays).toEqual(['2026-06-15'])

    // Subsequent unchanged background check calls activity_newest and skips deck_overview
    await loader.check()
    expect(calls).toEqual(['deck_overview', 'activity_newest'])
    expect(revisions).toBe(1)
  })

  it('forced refresh() after a write calls deck_overview directly without activity_newest', async () => {
    const calls: string[] = []
    let revisions = 0
    let step = 1
    const loader = new DeckLoader<LoaderOverview>({
      runCommand: async <Result>(name: string) => {
        calls.push(name)
        if (name === 'deck_overview') return makeOverview({ activityIds: [`act-${step}`] }) as Result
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
    expect(calls).toEqual(['deck_overview', 'deck_overview'])
    expect(revisions).toBe(2)

    // Next unchanged poll sees act-2 already in seen
    await loader.check()
    expect(calls).toEqual(['deck_overview', 'deck_overview', 'activity_newest'])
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
        if (name === 'deck_overview') {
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

    // Cold boot with examples === 'waiting' seeds examples and refetches deck_overview
    await loader.refresh()
    expect(calls).toEqual(['deck_overview', 'deck_overview'])
    expect(revisions).toBe(1)

    // Own quiet save does not refetch deck_overview while not quiet
    currentIds = ['own-1', 'seed-1']
    await loader.check()
    expect(calls).toEqual(['deck_overview', 'deck_overview', 'activity_newest'])
    expect(revisions).toBe(1)

    // Once quiet, background check catches up with deck_overview
    quiet = true
    await loader.check()
    expect(calls).toEqual([
      'deck_overview',
      'deck_overview',
      'activity_newest',
      'activity_newest',
      'deck_overview',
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

describe('overview module counts for Tasks and Tracker badges and CountWidget', () => {
  it('reads exact badge and widget counts from deck_overview modules with zero list RPCs', async () => {
    const today = new Date().toISOString().slice(0, 10)
    await ok('tasks_add', {
      tasks: [
        { title: 'Due today', due: today },
        { title: 'Overdue', due: '2020-01-01' },
        { title: 'No date' },
      ],
    })
    await ok('tracker_save', {
      items: [
        { title: 'Needs attention', status: 'needs_you' },
        { title: 'Watching item', status: 'watching' },
      ],
    })

    const overview = await ok<{ modules: Record<string, Record<string, unknown>> }>(
      'deck_overview',
      {},
    )
    const fetched = vi.spyOn(globalThis, 'fetch')
    try {
      expect(taskCountsFrom(overview.modules)).toEqual({
        open: 3,
        overdue: 1,
        today: 1,
        doneToday: 0,
      })
      expect(tasksBadgeFrom(overview.modules)).toEqual({ count: 2, label: '2 due' })
      expect(trackerBadgeFrom(overview.modules)).toEqual({ count: 1, label: '1 needs you' })
      expect(tasksBadgeFrom({})).toBeNull()
      expect(trackerBadgeFrom({})).toBeNull()
      expect(fetched).not.toHaveBeenCalled()
    } finally {
      fetched.mockRestore()
    }
  })
})

describe('CommandCache deduplication', () => {
  it('deduplicates in-flight and resolved calls per revision/today, evicts on change, and clears failures for retries', async () => {
    const cache = new CommandCache()
    let calls = 0
    let resolveFirst!: (value: { ok: number }) => void

    // Two concurrent consumers at revision 1, same name & input share one in-flight promise
    const load1 = () => {
      calls++
      return new Promise<{ ok: number }>((resolve) => {
        resolveFirst = resolve
      })
    }
    const p1 = cache.get(1, '2026-06-15', 'tasks_list', '{"limit":50}', load1)
    const p2 = cache.get(1, '2026-06-15', 'tasks_list', '{"limit":50}', load1)
    expect(p1).toBe(p2)
    expect(calls).toBe(1)

    resolveFirst({ ok: 1 })
    expect(await p1).toEqual({ ok: 1 })
    expect(await p2).toEqual({ ok: 1 })

    // Subsequent consumer at same revision & today reuses resolved result without new call
    const p3 = cache.get(1, '2026-06-15', 'tasks_list', '{"limit":50}', load1)
    expect(await p3).toEqual({ ok: 1 })
    expect(calls).toBe(1)

    // Different input issues its own call
    const pOther = cache.get(1, '2026-06-15', 'tasks_list', '{"limit":10}', async () => {
      calls++
      return { ok: 2 }
    })
    expect(await pOther).toEqual({ ok: 2 })
    expect(calls).toBe(2)

    // Revision advance evicts prior entries and refetches
    const pRev2 = cache.get(2, '2026-06-15', 'tasks_list', '{"limit":50}', async () => {
      calls++
      return { ok: 3 }
    })
    expect(await pRev2).toEqual({ ok: 3 })
    expect(calls).toBe(3)

    // Today advance evicts prior entries and refetches
    const pNextDay = cache.get(2, '2026-06-16', 'tasks_list', '{"limit":50}', async () => {
      calls++
      return { ok: 4 }
    })
    expect(await pNextDay).toEqual({ ok: 4 })
    expect(calls).toBe(4)

    // Transient failure is cleared so retry issues a fresh call and succeeds
    let attempt = 0
    const flaky = async () => {
      attempt++
      if (attempt === 1) throw new Error('Offline')
      return { ok: 5 }
    }
    const failA = cache.get(2, '2026-06-16', 'notes_list', '{}', flaky)
    const failB = cache.get(2, '2026-06-16', 'notes_list', '{}', flaky)
    expect(failA).toBe(failB)
    await expect(failA).rejects.toThrow('Offline')
    await expect(failB).rejects.toThrow('Offline')
    expect(attempt).toBe(1)

    // Retry after transient error is not served from failed cache
    const retry = cache.get(2, '2026-06-16', 'notes_list', '{}', flaky)
    expect(await retry).toEqual({ ok: 5 })
    expect(attempt).toBe(2)
  })
})
