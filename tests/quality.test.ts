import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { describe, expect, it, vi } from 'vitest'
import { commands } from '../src/worker/commands/index.js'
import { configuredEnv, ok, ORIGIN, refused, send, signToken, testEnv } from './helpers.js'

/** What each command that only reads is asked for, if it needs anything. */
async function inputs(): Promise<Record<string, object>> {
  const { note } = await ok<{ note: { id: string } }>('notes_add', { text: 'A note about bread' })
  const { activityId } = await ok<{ activityId: string }>('settings_update', {
    version: 1,
    appearance: 'dark',
  })
  await ok('tasks_add', { tasks: [{ title: 'Buy flour', due: '2026-07-01' }] })
  await ok('habits_add', { name: 'Read' })
  await ok('tracker_save', { items: [{ title: 'Parcel', group: 'Home', status: 'waiting' }] })
  await ok('events_edit', { changes: [{ action: 'add', title: 'Dentist', date: '2026-07-01' }] })
  await ok('theme_edit', { action: 'add', name: 'Plain' }).catch(() => undefined)
  return {
    record_read: { type: 'note', id: note.id },
    activity_list: { id: activityId },
    search: { query: 'bread' },
    calendar_list: { from: '2026-07-01', to: '2026-07-02' },
  }
}

it('answers every read tool in the shape it promises to agents', async () => {
  const asked = await inputs()
  const token = await signToken()
  const client = new Client(
    { name: 'test-agent', version: '1' },
    { versionNegotiation: { mode: 'auto' } },
  )
  await client.connect(
    new StreamableHTTPClientTransport(new URL('/mcp', ORIGIN), {
      requestInit: { headers: { 'Cf-Access-Jwt-Assertion': token } },
      fetch: (input, init) => send(String(input), init as RequestInit),
    }),
  )
  // Listed first, so that the client checks each answer against the tool's schema.
  const { tools } = await client.listTools()
  expect(tools.some(({ name }) => name === 'page_overview')).toBe(false)
  const reads = tools.filter(({ annotations }) => annotations?.readOnlyHint)
  expect(reads.length).toBeGreaterThan(8)
  for (const { name } of reads) {
    const result = await client.callTool({ name, arguments: { ...asked[name] } })
    expect(result.isError, `${name}: ${JSON.stringify(result.content)}`).toBeFalsy()
    expect(result.structuredContent, name).toBeDefined()
  }
  await client.close()
})

/**
 * A database that counts what is sent to it. The free plan allows 50 queries for each request, and
 * counts a batch as one: https://developers.cloudflare.com/d1/platform/limits/
 */
function counting() {
  let count = 0
  const real = Symbol('real')
  const wrap = (statement: any): any =>
    new Proxy(statement, {
      get(target, key) {
        if (key === real) return target
        if (key === 'bind') return (...values: unknown[]) => wrap(target.bind(...values))
        if (typeof target[key] !== 'function') return target[key]
        return (...values: unknown[]) => {
          if (['first', 'all', 'run', 'raw'].includes(key as string)) count++
          return target[key](...values)
        }
      },
    })
  const DB = new Proxy(testEnv.DB, {
    get(target: any, key) {
      if (key === 'prepare') return (sql: string) => wrap(target.prepare(sql))
      if (key === 'batch') {
        return (statements: any[]) => {
          count++
          return target.batch(statements.map((statement) => statement[real]))
        }
      }
      return target[key].bind(target)
    },
  }) as D1Database
  return { DB, count: () => count }
}

async function counted(name: string, input: object) {
  const { DB, count } = counting()
  const response = await send(
    `/api/commands/${name}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cf-Access-Jwt-Assertion': await signToken(),
      },
      body: JSON.stringify(input),
    },
    { env: { ...configuredEnv, DB } },
  )
  expect(response.status, `${name}: ${await response.clone().text()}`).toBe(200)
  return { queries: count(), result: (await response.json()) as any }
}

describe('the number of queries', () => {
  const many = (count: number, each: (index: number) => object) =>
    Array.from({ length: count }, (_, index) => each(index))

  it('stays within the free plan for the largest changes to tasks', async () => {
    const added = await counted('tasks_add', {
      tasks: many(50, (at) => ({ title: `T${at}`, due: '2027-01-01', repeat: { unit: 'day' } })),
    })
    const { tasks } = added.result
    const each = (version: number, changes: object) => ({
      tasks: tasks.map(({ id }: { id: string }) => ({ id, version, ...changes })),
    })
    const finished = await counted('tasks_update', each(1, { done: true }))
    const reopened = await counted('tasks_update', each(2, { done: false }))
    const deleted = await counted('tasks_delete', each(3, {}))
    const undone = await counted('undo', { activityId: deleted.result.activityId })
    await ok('tasks_delete', each(5, {}))
    const items = tasks.map(({ id }: { id: string }) => ({ type: 'task', id }))
    const erased = await counted('trash_erase', { items })
    for (const [name, { queries }] of Object.entries({
      added,
      finished,
      reopened,
      deleted,
      undone,
      erased,
    })) {
      expect(queries, name).toBeLessThanOrEqual(50)
    }
  })

  it('stays within it for the page and for search', async () => {
    await inputs()
    await ok('settings_update', { version: 2, comments: true })
    const { tasks } = await ok<{ tasks: { id: string }[] }>('tasks_list', {})
    const about = { type: 'task', id: tasks[0]!.id }
    await ok('comment_edit', { action: 'add', ...about, text: 'Which flour?' })
    const page = await counted('page_overview', {})
    const deck = await counted('deck_overview', {})
    expect(page.queries).toBeLessThanOrEqual(5)
    expect(deck.queries).toBeLessThanOrEqual(15)
    const { activityIds: _ids, touched: _touched, markers: _markers, ...shown } = page.result
    expect(shown).toEqual({
      dashboards: deck.result.dashboards,
      waitingComments: deck.result.waitingComments,
      settings: deck.result.settings,
      theme: deck.result.theme,
      examples: deck.result.examples,
    })
    expect((await counted('search', { query: 'bread' })).queries).toBeLessThanOrEqual(50)
    expect((await counted('activity_newest', {})).queries).toBeLessThanOrEqual(5)
  })

  it('does not read every note to move, tag or delete one', async () => {
    const add = async (title: string, parent: string | null = null) =>
      (await ok<{ note: { id: string } }>('notes_add', { title, text: 'x', parent })).note.id
    const [from, to] = [await add('From'), await add('To')]
    const [note] = [await add('Note', from), await add('Other')]
    const asked: string[] = []
    const DB = new Proxy(testEnv.DB, {
      get(target: any, key) {
        if (key === 'prepare') {
          return (sql: string) => {
            asked.push(sql)
            return target.prepare(sql)
          }
        }
        return target[key].bind(target)
      },
    }) as D1Database
    const change = async (input: object) => {
      const response = await send(
        '/api/commands/notes_organise',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Cf-Access-Jwt-Assertion': await signToken(),
          },
          body: JSON.stringify(input),
        },
        { env: { ...configuredEnv, DB } },
      )
      expect(response.status, await response.clone().text()).toBe(200)
    }
    await change({ action: 'change', notes: [`${note}@1`], parent: to, addTags: ['a'] })
    await change({ action: 'delete', notes: [`${to}@1`] })
    expect(asked.filter((sql) => /FROM notes WHERE deleted_at IS NULL ORDER BY/.test(sql))).toEqual(
      [],
    )
    const inside = asked.filter((sql) => sql.includes('RECURSIVE'))
    expect(inside.length).toBeGreaterThanOrEqual(3)
    for (const sql of inside) {
      const binds = sql.includes('?2') ? ['["a"]', 10] : ['["a"]']
      const { results } = await testEnv.DB.prepare(`EXPLAIN QUERY PLAN ${sql}`)
        .bind(...binds)
        .all<{ detail: string }>()
      const plan = results.map(({ detail }) => detail).join('\n')
      expect(plan).toContain('SEARCH notes')
      expect(plan).not.toContain('SCAN notes')
    }
  })

  it('uses indexes for trash counts, waiting comments, and tasks done today', async () => {
    const plan = async (sql: string, bind: unknown[] = []) => {
      const { results } = await testEnv.DB.prepare(`EXPLAIN QUERY PLAN ${sql}`)
        .bind(...bind)
        .all<{ detail: string }>()
      return results.map(({ detail }) => detail).join('\n')
    }

    // Those that grow without limit. The others only ever have a few rows.
    for (const table of ['tasks', 'notes', 'widgets', 'habit_check_ins', 'tracked_items']) {
      const detail = await plan(
        `SELECT COUNT(*) AS total FROM ${table} WHERE deleted_at IS NOT NULL`,
      )
      expect(detail, `${table} trash count`).toContain(`USING COVERING INDEX ${table}_trash`)
    }

    for (const [table, key, to] of [
      ['tasks', 'column', 'completedAt'],
      ['tracked_items', 'status', 'doneAt'],
    ]) {
      const detail = await plan(
        `SELECT * FROM ${table} WHERE deleted_at IS NULL AND data ->> '${key}' = 'done'
         ORDER BY data ->> '${to}' DESC LIMIT 50`,
      )
      expect(detail).toContain(`USING INDEX ${table}_done`)
      expect(detail).not.toContain('TEMP B-TREE')
    }

    const waiting = await plan(
      `SELECT * FROM comments
       WHERE deleted_at IS NULL AND data ->> 'waiting'
         AND ((data ->> 'type' = 'task' AND EXISTS (SELECT 1 FROM tasks AS there WHERE there.id = comments.data ->> 'item' AND there.deleted_at IS NULL)))
       ORDER BY seq LIMIT 100`,
    )
    expect(waiting, 'comments waiting').toContain('USING INDEX comments_waiting')
    expect(waiting, 'what they are about').toMatch(/SEARCH there .*\(id=\?\)/)

    const erased = await plan(
      `DELETE FROM comments WHERE data ->> 'item' IN (SELECT value FROM json_each(?1)) AND data ->> 'type' = 'task'`,
      ['["a"]'],
    )
    expect(erased, 'comments on what is deleted').toContain('USING INDEX comments_by_item')

    for (const [table, field] of [
      ['tasks', 'column'],
      ['tracked_items', 'status'],
    ]) {
      const open = await plan(
        `SELECT * FROM ${table} WHERE deleted_at IS NULL AND data ->> '${field}' <> 'done' ORDER BY seq LIMIT 1000`,
      )
      expect(open, `open ${table}`).toContain(`USING INDEX ${table}_open`)
    }

    const doneOn = await plan(
      `SELECT COUNT(*) AS total FROM tasks WHERE deleted_at IS NULL AND data ->> 'column' = ?1 AND data ->> 'completedOn' = ?2`,
      ['done', '2026-07-01'],
    )
    expect(doneOn, 'tasks completedOn').toContain('SEARCH tasks USING INDEX tasks_completed_on')
  })
})

describe('undo and restore', () => {
  it('bring back a tag with those inside it', async () => {
    await ok('notes_organise', { action: 'edit_tag', tag: 'work/clients' })
    const { activityId } = await ok<{ activityId: string }>('notes_organise', {
      action: 'delete_tag',
      tag: 'work',
    })
    await ok('undo', { activityId })
    const { tags } = await ok<{ tags: { path: string }[] }>('notes_list', { outline: true })
    expect(tags.map(({ path }) => path).sort()).toEqual(['work', 'work/clients'])
  })

  it('do not put notes or tags deeper than they can go', async () => {
    type Added = { note: { id: string; version: number } }
    const chain = async (length: number, parent: string | null = null) => {
      const ids: string[] = []
      for (let at = 0; at < length; at++) {
        const input = { title: 'x', parent: ids.at(-1) ?? parent }
        ids.push((await ok<Added>('notes_add', input)).note.id)
      }
      return ids
    }
    const five = await chain(5)
    const [moving] = await chain(1, five.at(-1))
    const moved = await ok<{ activityId: string }>('notes_update', {
      id: moving,
      version: 1,
      parent: null,
    })
    const inside = await chain(5, moving)
    await refused('undo', { activityId: moved.activityId }, 409, /up to 10 deep/)
    await ok('notes_organise', { action: 'delete', notes: [`${inside.at(-1)}@1`] })
    await ok('undo', { activityId: moved.activityId })

    // One in the trash whose place has moved further down meanwhile.
    const holding = await chain(5)
    const [gone] = await chain(1, holding.at(-1))
    await ok('notes_organise', { action: 'delete', notes: [`${gone}@1`] })
    const other = await chain(5)
    await ok('notes_update', { id: holding[0], version: 1, parent: other.at(-1) })
    await refused('trash_restore', { type: 'note', id: gone }, 409, /up to 10 deep/)
  })

  it('do not put a daily note that is used again inside itself, or too deep', async () => {
    type Added = { note: { id: string } }
    const note = async (input: object) => (await ok<Added>('notes_add', input)).note.id
    const daily = await note({ daily: '2026-07-04' })
    const inside = await note({ title: 'Inside', parent: daily })
    await ok('notes_organise', { action: 'delete', notes: [`${daily}@1`] })
    // What was inside it can come back without it.
    await ok('trash_restore', { type: 'note', id: inside })
    await refused('notes_add', { daily: '2026-07-04', parent: inside }, 409, /inside itself/)

    let deep: string | null = null
    for (let at = 0; at < 9; at++) deep = await note({ title: 'x', parent: deep })
    await refused('notes_add', { daily: '2026-07-04', parent: deep }, 409, /up to 10 deep/)
    expect(await note({ daily: '2026-07-04' })).toBe(daily)
  })

  it('can swap one open task for another on a deck that is full of them', async () => {
    const repeating = { title: 'Daily', due: '2026-07-01', repeat: { unit: 'day' } }
    const { tasks } = await ok<{ tasks: { id: string }[] }>('tasks_add', { tasks: [repeating] })
    await testEnv.DB.prepare(
      `WITH RECURSIVE n (i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 999)
       INSERT INTO tasks (id, data, version, created_at, created_by, updated_at, updated_by)
       SELECT 'full-' || i, data, version, created_at, created_by, updated_at, updated_by
       FROM tasks, n WHERE id = ?1`,
    )
      .bind(tasks[0]!.id)
      .run()
    const { activityId } = await ok<{ activityId: string }>('tasks_update', {
      tasks: [{ id: tasks[0]!.id, version: 1, done: true }],
    })
    await ok('undo', { activityId })
    expect((await ok<{ total: number }>('tasks_list', { limit: 1 })).total).toBe(1000)
  })

  it('do not take away the last dashboard, or the last column for open tasks', async () => {
    const added = await ok<{ activityId: string }>('dashboard_edit', { action: 'add', name: 'B' })
    await ok('dashboard_edit', { action: 'delete', id: 'home', version: 1 })
    await refused('undo', { activityId: added.activityId }, 409, /./)
    const column = await ok<{ activityId: string }>('task_board_edit', {
      kind: 'column',
      action: 'add',
      name: 'New',
    })
    for (const id of ['todo', 'doing']) {
      await ok('task_board_edit', { kind: 'column', action: 'delete', id, version: 1 })
    }
    await refused('undo', { activityId: column.activityId }, 409, /./)
    await ok('tasks_add', { tasks: [{ title: 'Still somewhere to go' }] })
  })

  it('do not put a page inside itself', async () => {
    const add = async (text: string) =>
      (await ok<{ note: { id: string } }>('notes_add', { text })).note.id
    const [a, b] = [await add('A'), await add('B')]
    const move = (id: string, parent: string | null) =>
      ok<{ activityId: string }>('notes_organise', { action: 'change', notes: [id], parent })
    await move(a, b)
    const out = await move(a, null)
    await move(b, a)
    await refused('undo', { activityId: out.activityId }, 409, /./)
  })
})

it('reads history from before a setting was added', async () => {
  const { activityId } = await ok<{ activityId: string }>('settings_update', {
    version: 1,
    appearance: 'dark',
  })
  await testEnv.DB.prepare(
    `UPDATE changes SET after = json_remove(after, '$.data.name') WHERE record_type = 'settings'`,
  ).run()
  await ok('activity_list', {})
  await ok('activity_list', { id: activityId })
})

it('finds words that start with an accented capital, however they are typed', async () => {
  await ok('notes_add', { text: 'École trip' })
  for (const query of ['École', 'école']) {
    const { results } = await ok<{ results: unknown[] }>('search', { query })
    expect(results, query).toHaveLength(1)
  }
})

it('tells the page when a followed calendar was checked', async () => {
  const file = (title: string) =>
    ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:1', `SUMMARY:${title}`, 'DTSTART:20260710T080000Z']
      .concat('END:VEVENT', 'END:VCALENDAR')
      .join('\r\n')
  const url = 'https://calendar.example.com/private-a1b2c3/basic.ics'
  const fetched = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async () => new Response(file('A')))
  const newest = async () => (await ok<{ ids: string[] }>('activity_newest', {})).ids
  try {
    const none = await newest()
    const { id } = await ok<{ id: string }>('calendar_feed_edit', { action: 'add', name: 'W', url })
    const before = await newest()
    expect(before.length).toBe(none.length + 2)
    expect(await newest()).toEqual(before)
    vi.useFakeTimers({ now: Date.now() + 60_000, toFake: ['Date'] })
    await ok('calendar_feed_edit', { action: 'refresh', id })
    const after = await newest()
    expect(after).not.toEqual(before)
    // Its address is a secret, even from the page.
    expect(JSON.stringify(after)).not.toContain('private-a1b2c3')
  } finally {
    vi.useRealTimers()
    fetched.mockRestore()
  }
})

it('has a description for every command', () => {
  for (const { name, description } of commands) expect(description.length, name).toBeGreaterThan(20)
})
