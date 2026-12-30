import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { DetailsButton } from '../src/app/history-details-button.js'
import { THEME_COLOURS } from '../src/shared/theme.js'
import { Draft } from '../src/worker/commands/store.js'
import { MAX_OPEN } from '../src/modules/tasks/limits.js'
import { recordTypes } from '../src/worker/commands/types.js'
import { command, configuredEnv, ok, refused, send, signToken, testEnv } from './helpers.js'

interface Written {
  activityId: string
  note: { id: string; version: number; text: string }
}
interface Overview {
  noteCount: number
  trashCount: number
  notes: { id: string; text: string; version: number }[]
}
interface Log {
  activity: { id: string; summary: string; canUndo: boolean; undoes: string | null }[]
}

const add = (text: string) => ok<Written>('notes_add', { text })
const edit = ({ note }: Written, text: string) =>
  ok<Written>('notes_update', { id: note.id, version: note.version, text })
const remove = async ({ note }: Written) => ({
  ...(await ok<Written>('notes_organise', {
    action: 'delete',
    notes: [`${note.id}@${note.version}`],
  })),
  note,
})
const undo = ({ activityId }: { activityId: string }) =>
  ok<{ activityId: string }>('undo', { activityId })
const overview = async () => {
  const [notes, deck] = await Promise.all([
    ok<Omit<Overview, 'trashCount'>>('notes_list', {}),
    ok<Pick<Overview, 'trashCount'>>('deck_overview', {}),
  ])
  return { ...notes, trashCount: deck.trashCount }
}
const log = (input = {}) => ok<Log>('activity_list', input)

describe('editing', () => {
  it('saves the new text as a new version', async () => {
    const added = await add('First')
    const edited = await edit(added, '  Second ')
    expect(edited.note).toMatchObject({ id: added.note.id, version: 2, text: 'Second' })
    expect(await overview()).toMatchObject({
      noteCount: 1,
      notes: [{ text: 'Second', version: 2 }],
    })
  })

  it('refuses a version that is out of date', async () => {
    const added = await add('First')
    await edit(added, 'Second')
    const stale = { id: added.note.id, version: 1 }
    await refused('notes_update', { ...stale, text: 'Lost' }, 409, /version 2/)
    await refused('notes_update', { ...stale, version: 3, text: 'Lost' }, 409, /changed since/)
  })

  it('lets only one of two simultaneous edits through', async () => {
    const added = await add('First')
    // Hold both back until each has read version 1.
    const batch = testEnv.DB.batch.bind(testEnv.DB)
    let waiting = 0
    let release = () => {}
    const bothRead = new Promise<void>((resolve) => (release = resolve))
    const spy = vi.spyOn(testEnv.DB, 'batch').mockImplementation(async (statements) => {
      if (++waiting === 2) release()
      await bothRead
      return batch(statements) as never
    })
    const input = { id: added.note.id, version: 1 }
    const responses = await Promise.all([
      command('notes_update', { ...input, text: 'A' }),
      command('notes_update', { ...input, text: 'B' }),
    ])
    spy.mockRestore()

    expect(responses.map((response) => response.status).sort()).toEqual([200, 409])
    const winner = await responses.find((response) => response.ok)!.json<Written>()
    expect(await overview()).toMatchObject({ notes: [{ text: winner.note.text, version: 2 }] })
    expect((await log()).activity).toHaveLength(2)
  })

  it('refuses a note that does not exist', async () => {
    await refused('notes_update', { id: 'nope', version: 1, text: 'x' }, 404, /no note/)
  })
})

describe('the trash', () => {
  it('holds deleted notes until they are restored', async () => {
    const kept = await add('Kept')
    const deleted = await remove(await add('Deleted\n  note'))
    expect(await overview()).toMatchObject({
      noteCount: 1,
      trashCount: 1,
      notes: [{ id: kept.note.id }],
    })
    expect(await ok('trash_list', {})).toMatchObject({
      items: [{ type: 'note', id: deleted.note.id, title: 'Deleted note' }],
    })

    const { id } = deleted.note
    await refused('notes_update', { id, version: 2, text: 'x' }, 409, /in the trash/)
    await refused('notes_organise', { action: 'delete', notes: [`${id}@2`] }, 409, /in the trash/)

    await ok('trash_restore', { type: 'note', id })
    expect(await overview()).toMatchObject({ noteCount: 2, trashCount: 0 })
    expect(await ok('trash_list', {})).toEqual({ items: [] })
    await refused('trash_restore', { type: 'note', id }, 409, /not in the trash/)
  })

  it('counts them for the page', async () => {
    expect(await ok('trash_count', {})).toEqual({ total: 0 })
    const { note } = await ok<Written>('notes_add', { text: 'Gone' })
    await ok('notes_organise', { action: 'delete', notes: [`${note.id}@1`] })
    expect(await ok('trash_count', {})).toEqual({ total: 1 })
  })

  it('refuses unknown kinds and ids', async () => {
    await refused('trash_restore', { type: 'activity', id: 'x' }, 400, /./)
    await refused('trash_restore', { type: 'note', id: 'x' }, 404, /no note/)
  })
})

describe('undo', () => {
  it('reverses adding, editing, deleting and restoring', async () => {
    const added = await add('First')
    const edited = await edit(added, 'Second')
    await undo(edited)
    expect(await overview()).toMatchObject({ notes: [{ text: 'First', version: 3 }] })

    const current = (await overview()).notes[0]!
    const deleted = await ok<Written>('notes_organise', {
      action: 'delete',
      notes: [`${current.id}@${current.version}`],
    })
    await undo(deleted)
    expect(await overview()).toMatchObject({ noteCount: 1, trashCount: 0 })

    const other = await add('Other')
    await undo(other)
    expect(await overview()).toMatchObject({ noteCount: 1, trashCount: 1 })

    const restored = await ok<Written>('trash_restore', { type: 'note', id: other.note.id })
    await undo(restored)
    expect(await overview()).toMatchObject({ noteCount: 1, trashCount: 1 })
  })

  it('counts the size of a widget that gets its long text back', async () => {
    const long = 'x'.repeat(3_900)
    const { widgets } = await ok<any>('widgets_add', {
      widgets: [{ type: 'text', settings: { text: long } }],
    })
    const { id, version } = widgets[0]
    const shorter = await ok<Written>('widget_update', { id, version, settings: { text: 'x' } })
    // Others take almost all of the room.
    await testEnv.DB.prepare(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 5)
       INSERT INTO widgets (id, data, version, created_at, created_by, updated_at, updated_by)
       SELECT 'big-' || i, json_set(data, '$.settings.text', ?1), 1,
         created_at, created_by, updated_at, updated_by FROM widgets, n WHERE id = ?2`,
    )
      .bind('x'.repeat(999_500), id)
      .run()
    await refused('undo', { activityId: shorter.activityId }, 409, /hold too much/)
  })

  it('keeps to the limits when it opens a finished task, or takes back a name', async () => {
    const { tasks } = await ok<any>('tasks_add', { tasks: [{ title: 'Done' }] })
    const { id } = tasks[0]
    const finished = await ok<Written>('tasks_update', { tasks: [{ id, version: 1, done: true }] })
    await testEnv.DB.prepare(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${MAX_OPEN})
       INSERT INTO tasks (id, data, version, created_at, created_by, updated_at, updated_by)
       SELECT 'full-' || i, json_set(data, '$.column', 'todo'), 1,
         created_at, created_by, updated_at, updated_by FROM tasks, n WHERE id = ?1`,
    )
      .bind(id)
      .run()
    await refused('undo', { activityId: finished.activityId }, 409, /open tasks/)

    await ok('notes_add', { text: 'x', tags: ['old'] })
    const renamed = await ok<Written>('notes_organise', {
      action: 'edit_tag',
      tag: 'old',
      newPath: 'new',
    })
    await ok('notes_add', { text: 'y', tags: ['old'] })
    await refused('undo', { activityId: renamed.activityId }, 409, /old/)
  })

  it('can itself be undone, again and again', async () => {
    const edited = await edit(await add('First'), 'Second')
    const undone = await undo(edited)
    const redone = await undo(undone)
    expect((await overview()).notes[0]!.text).toBe('Second')
    await undo(redone)
    expect((await overview()).notes[0]!.text).toBe('First')
    expect((await log()).activity.slice(0, 3)).toMatchObject([
      { summary: 'Undid: Edited a note', undoes: redone.activityId, canUndo: true },
      { summary: 'Redid: Edited a note', undoes: undone.activityId, canUndo: false },
      { summary: 'Undid: Edited a note', undoes: edited.activityId, canUndo: false },
    ])
  })

  it('is refused once the item has changed again', async () => {
    const added = await add('First')
    const edited = await edit(added, 'Second')
    expect((await log()).activity.map((entry) => entry.canUndo)).toEqual([true, false])
    await refused('undo', { activityId: added.activityId }, 409, /changed again/)
    await undo(edited)
    await refused('undo', { activityId: edited.activityId }, 409, /changed again/)
  })

  it('is refused for an unknown entry', async () => {
    await refused('undo', { activityId: 'nope' }, 404, /no activity/)
  })
})

describe('history', () => {
  it('lists the changes to one note', async () => {
    const edited = await edit(await add('First'), 'Second')
    await add('Unrelated')
    const { activity } = await log({ recordId: edited.note.id })
    expect(activity.map((entry) => entry.summary)).toEqual(['Edited a note', 'Added a note'])
  })

  it('shows what a change replaced', async () => {
    const added = await add('First')
    const edited = await edit(added, 'Second')
    expect(await ok('activity_list', { id: edited.activityId })).toMatchObject({
      activity: [
        {
          changes: [
            {
              version: 2,
              title: 'Second',
              before: { data: { text: 'First' }, inTrash: false },
              after: { data: { text: 'Second' }, inTrash: false },
            },
          ],
        },
      ],
    })
    expect(await ok('activity_list', { id: added.activityId })).toMatchObject({
      activity: [{ changes: [{ before: null }] }],
    })
  })

  it('aligns the details toggle aria-label with its visible text when expanded', () => {
    const change = 'Edited a note, Second'
    const collapsed = renderToStaticMarkup(
      createElement(DetailsButton, { expanded: false, change }),
    )
    expect(collapsed).toContain('aria-expanded="false"')
    expect(collapsed).toContain(`aria-label="Details: ${change}"`)
    expect(collapsed).toContain('>Details</button>')

    const expanded = renderToStaticMarkup(createElement(DetailsButton, { expanded: true, change }))
    expect(expanded).toContain('aria-expanded="true"')
    expect(expanded).toContain(`aria-label="Hide details: ${change}"`)
    expect(expanded).toContain('>Hide details</button>')
  })
})

it('shows what the deck set up itself under the name the project has now', async () => {
  const actor = JSON.stringify({ subject: 'pobdeck', name: 'POBdeck', via: 'ui', client: null })
  await testEnv.DB.prepare(
    "INSERT INTO activity (id, command, summary, actor, created_at) VALUES ('old', 'setup', 'Set up', ?1, '2026-12-21T10:00:00.000Z')",
  )
    .bind(actor)
    .run()
  const { activity } = await ok<{ activity: { id: string; by: { name: string } }[] }>(
    'activity_list',
    {},
  )
  expect(activity.find(({ id }) => id === 'old')?.by.name).toBe('BotDeck')
})

describe('the activity list', () => {
  it('can be narrowed to who made a change and to what, and goes further back', async () => {
    const actor = JSON.stringify({ subject: 'a', name: 'Sam', via: 'mcp', client: 'Helper' })
    await add('First')
    await add('Second')
    await ok('tasks_add', { tasks: [{ title: 'A task' }] })
    const { activity } = await log()
    await testEnv.DB.prepare('UPDATE activity SET actor = ?1 WHERE id = ?2')
      .bind(actor, activity[2]!.id)
      .run()
    const ids = async (input: object) => (await log(input)).activity.map(({ id }) => id)
    expect(await ids({ by: 'agents' })).toEqual([activity[2]!.id])
    expect(await ids({ by: 'owner' })).toEqual([activity[0]!.id, activity[1]!.id])
    expect(await ids({ type: 'task' })).toEqual([activity[0]!.id])
    expect(await ids({ type: 'note', by: 'owner' })).toEqual([activity[1]!.id])
    expect(await ids({ limit: 1, before: activity[1]!.id })).toEqual([activity[2]!.id])
  })
})

describe('stored change titles', () => {
  it('stores shortened titles on writes, sitting replacements, and undos', async () => {
    const longText = `  ${'A'.repeat(95)}  `
    const added = await add(longText)
    const stored = await testEnv.DB.prepare('SELECT title FROM changes WHERE activity_id = ?1')
      .bind(added.activityId)
      .first<{ title: string | null }>()
    expect(stored?.title).toBe(`${'A'.repeat(79)}…`)

    // Sitting replacement updates the stored title to the latest version.
    const sittingStart = await ok<Written>('notes_add', { text: 'Initial sitting', autosave: true })
    const sittingEnd = await ok<Written>('notes_update', {
      id: sittingStart.note.id,
      version: sittingStart.note.version,
      text: 'Updated sitting title',
      autosave: true,
    })
    const sittingRow = await testEnv.DB.prepare('SELECT title FROM changes WHERE activity_id = ?1')
      .bind(sittingEnd.activityId)
      .first<{ title: string | null }>()
    expect(sittingRow?.title).toBe('Updated sitting title')

    // Undo stores the restored state's title.
    const edited = await edit(added, 'Shorter title')
    const undone = await undo(edited)
    const undoRow = await testEnv.DB.prepare('SELECT title FROM changes WHERE activity_id = ?1')
      .bind(undone.activityId)
      .first<{ title: string | null }>()
    expect(undoRow?.title).toBe(`${'A'.repeat(79)}…`)
  })

  it('returns after = NULL in list mode for stored titles and falls back when title is NULL', async () => {
    const fresh = await add(`Fresh note\n\n${'x'.repeat(5000)}`)
    const legacy = await add('Legacy note before migration')
    await testEnv.DB.prepare('UPDATE changes SET title = NULL WHERE activity_id = ?1')
      .bind(legacy.activityId)
      .run()

    const captured: {
      activity_id: string
      before: string | null
      after: string | null
      title: string | null
    }[] = []
    const wrap = (sql: string, statement: any): any =>
      new Proxy(statement, {
        get(target, key) {
          if (key === 'bind') return (...values: unknown[]) => wrap(sql, target.bind(...values))
          if (key === 'all' && sql.includes('FROM changes AS c')) {
            return async (...values: unknown[]) => {
              const res = await target.all(...values)
              captured.push(...res.results)
              return res
            }
          }
          return typeof target[key] === 'function' ? target[key].bind(target) : target[key]
        },
      })
    const DB = new Proxy(testEnv.DB, {
      get(target: any, key) {
        if (key === 'prepare') return (sql: string) => wrap(sql, target.prepare(sql))
        return typeof target[key] === 'function' ? target[key].bind(target) : target[key]
      },
    }) as D1Database

    const response = await send(
      '/api/commands/activity_list',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Cf-Access-Jwt-Assertion': await signToken(),
        },
        body: JSON.stringify({}),
      },
      { env: { ...configuredEnv, DB } },
    )
    expect(response.status).toBe(200)
    const body = (await response.json()) as {
      activity: { id: string; changes: { title: string }[] }[]
    }

    const freshRow = captured.find((row) => row.activity_id === fresh.activityId)
    const legacyRow = captured.find((row) => row.activity_id === legacy.activityId)
    expect(freshRow).toMatchObject({ title: expect.any(String), before: null, after: null })
    expect(legacyRow).toMatchObject({ title: null, before: null, after: expect.any(String) })

    expect(body.activity.find((e) => e.id === fresh.activityId)?.changes[0]?.title).toBe(
      `${'Fresh note ' + 'x'.repeat(68)}…`,
    )
    expect(body.activity.find((e) => e.id === legacy.activityId)?.changes[0]?.title).toBe(
      'Legacy note before migration',
    )

    // Empty-string stored title is returned as-is without falling back to record_type.
    await testEnv.DB.prepare("UPDATE changes SET title = '' WHERE activity_id = ?1")
      .bind(fresh.activityId)
      .run()
    const withEmpty = await ok<{ activity: { id: string; changes: { title: string }[] }[] }>(
      'activity_list',
      {},
    )
    expect(withEmpty.activity.find((e) => e.id === fresh.activityId)?.changes[0]?.title).toBe('')

    // Detail mode still returns full before/after snapshots.
    const detail = await ok<{
      activity: { changes: { before: unknown; after: { data: { text: string } } }[] }[]
    }>('activity_list', { id: fresh.activityId })
    expect(detail.activity[0]?.changes[0]?.before).toBeNull()
    expect(detail.activity[0]?.changes[0]?.after.data.text).toHaveLength(
      'Fresh note\n\n'.length + 5000,
    )
  })

  it('matches legacy title computation for every registered record type', async () => {
    const actor = { subject: 'owner-id', name: 'owner', via: 'ui' as const, client: null }
    const now = '2026-12-28T10:00:00.000Z'
    const samples: Record<string, object> = {
      settings: {
        name: 'My Deck',
        appearance: 'system',
        theme: 'fun',
        timezone: 'Europe/London',
        dayStartsAt: 0,
        language: 'system',
        comments: true,
        modulesOff: [],
        sidebar: [],
        phoneBar: [],
      },
      agent_email: {
        name: 'Muse',
        from: 'me@example.com',
        to: 'agent@example.com',
        on: true,
      },
      dashboard: { name: 'Work', icon: '' },
      widget: {
        dashboard: 'home',
        type: 'room',
        title: '',
        settings: { character: { name: 'Pip' } },
        position: { x: 0, y: 0, w: 4, h: 4 },
      },
      theme: {
        name: 'Ocean',
        corners: 'round',
        light: Object.fromEntries(Object.keys(THEME_COLOURS).map((k) => [k, '#112233'])),
        dark: Object.fromEntries(Object.keys(THEME_COLOURS).map((k) => [k, '#112233'])),
      },
      comment: {
        type: 'note',
        item: 'n-1',
        text: 'Please check this note carefully',
        waiting: true,
      },
      event: {
        title: 'Dentist',
        date: '2026-12-30',
        endDate: '',
        time: '',
        endTime: '',
        place: '',
        note: '',
        colour: 'blue',
        repeat: null,
        skip: [],
      },
      calendar_feed: { name: 'Work Calendar', colour: 'blue' },
      habit: {
        name: 'Read 20 pages',
        colour: 'blue',
        every: 'day',
        weekdays: [],
        target: 1,
        order: 0,
        established: null,
        followedFrom: null,
      },
      'check-in': { habit: 'h-1', name: 'Read 20 pages', date: '2026-12-28', count: 1 },
      'tracked item': {
        title: 'Boiler service',
        group: 'Home',
        status: 'watching',
        headline: '',
        details: '',
        source: '',
        url: '',
        date: null,
        request: '',
        doneAt: null,
      },
      task: {
        title: 'Buy flour',
        notes: '',
        column: 'todo',
        category: null,
        due: null,
        priority: 'none',
        subtasks: [],
        repeat: null,
        order: 0,
        completedAt: null,
        completedOn: null,
        repeated: null,
      },
      'task column': { name: 'Blocked', order: 3 },
      'task category': { name: 'Errands', colour: 'blue' },
      image: { name: 'sunset.png', alt: 'Sunset', type: 'image/png', bytes: 1024 },
      connection: { name: 'Home Assistant', shared: false, minutes: 10, readings: [] },
      note: { title: '', text: '# **Heading** with _Markdown_ and [a link](https://example.com)' },
      'note tag': { name: 'clients', colour: 'blue', parent: null },
      'note order': { notes: ['n-1'] },
    }

    const covered = new Set<string>()
    for (const type of recordTypes) {
      const raw = samples[type.name]
      expect(raw, `missing sample data for record type: ${type.name}`).toBeDefined()
      const parsed = type.schema.parse(raw)
      const draft = new Draft(actor, now)
      draft.create(type, parsed, `sample-${type.name.replaceAll(' ', '-')}`)
      await draft.commit(testEnv.DB, null, {
        command: `test_${type.name}`,
        summary: `Added ${type.name}`,
      })
      covered.add(type.name)
    }
    expect(covered.size).toBe(recordTypes.length)

    const { results: storedRows } = await testEnv.DB.prepare(
      'SELECT record_type, title FROM changes',
    ).all<{ record_type: string; title: string | null }>()
    expect(storedRows.every((row) => row.title !== null)).toBe(true)

    const withStoredTitles = await ok<{
      activity: { id: string; changes: { type: string; id: string; title: string }[] }[]
    }>('activity_list', { limit: 100 })

    // Verify widget custom label function and untitled Markdown note title specifically.
    const allChanges = withStoredTitles.activity.flatMap((entry) => entry.changes)
    expect(allChanges.find((c) => c.type === 'widget')?.title).toBe('Jolly’s room')
    expect(allChanges.find((c) => c.type === 'note')?.title).toBe(
      'Heading with Markdown and a link',
    )
    expect(allChanges.find((c) => c.type === 'check-in')?.title).toBe(
      'Read 20 pages, 2026-12-28: 1',
    )

    // Clear all stored titles to force legacy `after` fallback and verify exact parity.
    await testEnv.DB.prepare('UPDATE changes SET title = NULL').run()
    const withLegacyFallback = await ok<typeof withStoredTitles>('activity_list', { limit: 100 })
    expect(withStoredTitles).toEqual(withLegacyFallback)
  })
})
