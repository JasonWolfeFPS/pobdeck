import { describe, expect, it } from 'vitest'
import { commands } from '../src/worker/commands/index.js'
import fox from '../src/modules/room/muse-room/scene/characters/fox.json'
import house from '../src/modules/room/muse-room/scene/homes/house.json'
import twoRooms from '../src/modules/room/muse-room/scene/homes/two-rooms.json'
import { command, ok, refused, testEnv } from './helpers.js'

interface Added {
  widgets: { id: string; version: number; settings: { character: string } }[]
}
const add = (settings: object = {}) =>
  ok<Added>('widgets_add', { widgets: [{ type: 'room', settings }] }).then(
    ({ widgets }) => widgets[0]!,
  )
const change = (part: number, values: object) => ({
  ...fox,
  parts: fox.parts.map((each, index) => (index === part ? { ...each, ...values } : each)),
})

describe('the room', () => {
  it('starts with Jolly, and takes a character as an object or as text', async () => {
    const room = await add()
    expect(room.settings.character).toBe('')
    const { widget } = await ok<{ widget: typeof room & object }>('widget_update', {
      id: room.id,
      version: room.version,
      settings: { character: fox },
    })
    expect(JSON.parse(widget.settings.character).name).toBe('Fox')
    expect((await add({ character: JSON.stringify(fox) })).settings.character).toBe(
      widget.settings.character,
    )
  })

  it('tells the form that the character can be left empty', async () => {
    const { types } = await ok<{
      types: { settings: { required?: string[] } }[]
    }>('widget_types', { type: 'room' })
    expect(types[0]!.settings.required ?? []).not.toContain('character')
  })

  it('lets an agent decorate it, and refuses what there is none of', async () => {
    const room = await add()
    expect(room.settings).toMatchObject({ outside: 'now', walls: 'sage', pet: 'cat', tasks: true })
    const { widget } = await ok<{ widget: { settings: object } }>('widget_update', {
      id: room.id,
      version: room.version,
      settings: { walls: 'plum', rug: 'stars', poster: 'moon', pet: 'none', agent: false },
    })
    expect(widget.settings).toMatchObject({ walls: 'plum', rug: 'stars', agent: false })
    await refused(
      'widgets_add',
      { widgets: [{ type: 'room', settings: { walls: 'gold' } }] },
      400,
      /walls/,
    )
  })

  it('keeps a file that it would accept again', async () => {
    const { settings } = await add({ character: fox })
    expect((await add({ character: settings.character })).settings.character).toBe(
      settings.character,
    )
  })

  it.each<[string, unknown, RegExp]>([
    ['text that is not a file', 'a fox', /not a character file/],
    ['an unknown material', change(0, { material: 'nope' }), /no material called/],
    ['an unknown setting', change(0, { script: 'alert(1)' }), /script/],
    [
      'an address for a colour',
      { ...fox, laptop: { colour: 'url(https://x.example)' } },
      /colour like/,
    ],
    ['one that is too long', 'x'.repeat(200_001), /up to 50000/],
  ])('refuses %s, and says why', async (_name, character, message) => {
    await refused(
      'widgets_add',
      { widgets: [{ type: 'room', settings: { character } }] },
      400,
      message,
    )
  })

  it('gives agents its directions only when they ask for them', async () => {
    type Types = { types: { type: string; guide?: string }[] }
    const all = await ok<Types>('widget_types', {})
    expect(all.types.every(({ guide }) => guide === undefined)).toBe(true)
    const { types } = await ok<Types>('widget_types', { type: 'room' })
    expect(types.map(({ type }) => type)).toEqual(['room'])
    // The two are too long for some agents to receive at once.
    expect(types[0]!.guide).toContain('`room:character` or `room:rooms`')
    for (const [part, title] of [
      ['character', '# How to make a character file'],
      ['rooms', '# How to make a rooms file'],
    ]) {
      const { types } = await ok<Types>('widget_types', { type: `room:${part}` })
      expect(types.map(({ type }) => type)).toEqual(['room'])
      expect(types[0]!.guide).toContain(title)
      expect(types[0]!.guide).toContain('widget_update')
      expect(types[0]!.guide).not.toMatch(/\{(things|check|compare)\}/)
      expect(JSON.stringify(types).length).toBeLessThan(65_000)
    }
    for (const type of ['nope', 'room:nope', 'room:constructor', 'markdown:rooms'])
      await refused('widget_types', { type }, 400, new RegExp(`no ${type} widget`))
  })

  it('does not send agents the whole file with the rest of the deck', async () => {
    const { id } = await add({ character: fox })
    const overview = commands.find(({ name }) => name === 'deck_overview')!
    const full = await ok<Record<string, unknown>>('deck_overview', {})
    expect(JSON.stringify(full)).toContain('coat trim')
    const brief = JSON.stringify(overview.forAgents!(full))
    expect(brief).toContain('Fox. For the whole file')
    expect(brief).not.toContain('coat trim')
    const { data } = await ok<{ data: Added['widgets'][number] }>('record_read', {
      type: 'widget',
      id,
    })
    expect(data.settings.character).toContain('coat trim')
  })

  it('does not send agents the file back when they add or change the widget', async () => {
    const said = (name: string, result: Record<string, unknown>) =>
      JSON.stringify(commands.find((each) => each.name === name)!.forAgents!(result))
    const settings = { character: fox }
    const added = await ok<Added & Record<string, unknown>>('widgets_add', {
      widgets: [{ type: 'room', settings }],
    })
    const { id, version } = added.widgets[0]!
    const updated = await ok<Record<string, unknown>>('widget_update', { id, version, settings })
    for (const answer of [said('widgets_add', added), said('widget_update', updated)]) {
      expect(answer).toContain('Fox. For the whole file')
      expect(answer).not.toContain('coat trim')
    }
  })

  it('leaves the file out of search', async () => {
    await add({ character: fox })
    expect(await (await command('search', { query: 'raincoat' })).json()).toMatchObject({
      results: [],
    })
  })

  describe('its rooms', () => {
    type Room = Added['widgets'][number] & { settings: { rooms: string; walls: string } }

    it('starts with the usual one, and takes a file as an object or as text', async () => {
      const room = (await add()) as Room
      expect(room.settings.rooms).toBe('')
      const { widget } = await ok<{ widget: Room }>('widget_update', {
        id: room.id,
        version: room.version,
        settings: { rooms: twoRooms },
      })
      expect(JSON.parse(widget.settings.rooms)).toEqual(twoRooms)
      const same = (await add({ rooms: widget.settings.rooms })) as Room
      expect(same.settings.rooms).toBe(widget.settings.rooms)
      const back = await ok<{ widget: Room }>('widget_update', {
        id: room.id,
        version: widget.version,
        settings: { rooms: '' },
      })
      expect(back.widget.settings).toMatchObject({ rooms: '', walls: 'sage' })
    })

    const one = (...things: object[]) => ({
      format: 'botdeck-home/1',
      rooms: [{ name: 'A', things: [{ is: 'armchair', at: [3, 0.6] }, ...things] }],
    })
    it.each<[string, unknown, RegExp]>([
      ['text that is not a file', 'a kitchen', /not a rooms file/],
      ['a character', fox, /botdeck-home/],
      ['what there is none of', one({ is: 'piano', at: [1, 1] }), /Choose from/],
      ['what does not fit', one({ is: 'bed', at: [0, 3] }), /out of the room at the left/],
      ['a setting there is none of', one({ is: 'cat', at: [1, 1], onclick: 'x()' }), /onclick/],
      ['one that is too long', 'x'.repeat(200_001), /up to 50000/],
    ])('refuses %s, and says why', async (_name, rooms, message) => {
      await refused(
        'widgets_add',
        { widgets: [{ type: 'room', settings: { rooms } }] },
        400,
        message,
      )
    })

    it('takes a house with stairs, and says what is wrong with them', async () => {
      const room = (await add({ rooms: house })) as Room
      expect(JSON.parse(room.settings.rooms)).toEqual(house)
      const flat = { ...house, rooms: house.rooms.map((each) => ({ ...each, level: 0 })) }
      await refused(
        'widgets_add',
        { widgets: [{ type: 'room', settings: { rooms: flat } }] },
        400,
        /one level/,
      )
    })

    it('tells an agent what is wrong without changing anything', async () => {
      const room = await add()
      const trying = { id: room.id, version: room.version, dryRun: true }
      await ok('widget_update', { ...trying, settings: { rooms: twoRooms } })
      await refused(
        'widget_update',
        { ...trying, settings: { rooms: one({ is: 'bed', at: [0, 3] }) } },
        400,
        /Move it in/,
      )
      const { data } = await ok<{ data: Room }>('record_read', { type: 'widget', id: room.id })
      expect(data.settings.rooms).toBe('')
    })

    it('sends agents only the names, and leaves the file out of search', async () => {
      const added = await ok<Record<string, unknown>>('widgets_add', {
        widgets: [{ type: 'room', settings: { rooms: twoRooms } }],
      })
      const said = JSON.stringify(
        commands.find(({ name }) => name === 'widgets_add')!.forAgents!(added),
      )
      expect(said).toContain('Study, Kitchen. For the whole file')
      expect(said).not.toContain('side counter')
      expect(await (await command('search', { query: 'side counter' })).json()).toMatchObject({
        results: [],
      })
    })

    it('takes a character and rooms that are both as long as they can be', async () => {
      const parts = Array.from({ length: 20 }, () => ({
        shape: 'soft',
        size: [0.1234, 0.1234, 0.1234],
        at: [0.0123, 0.5123, 0.0123],
        colour: '#a9bfae',
      }))
      const things = Array.from({ length: 15 }, (_, i) => ({
        is: 'made',
        id: `shape ${i}`,
        at: [1 + (i % 5) * 0.6, 3 + Math.floor(i / 5) * 0.6],
        parts,
      }))
      const { name } = one().rooms[0]!
      const rooms = { ...one(), rooms: [{ name, things: [...one().rooms[0]!.things, ...things] }] }
      const long = JSON.stringify(rooms)
      const settings = { rooms: long, character: JSON.stringify(fox) }
      const body = {
        widgets: [
          { type: 'room', settings },
          { type: 'room', settings },
        ],
      }
      expect(JSON.stringify(body).length).toBeGreaterThan(64 * 1024)
      await ok('widgets_add', body)
    })

    it('does not check a file again when something else changes', async () => {
      const { widgets } = await ok<{ widgets: { id: string; version: number }[] }>('widgets_add', {
        widgets: [{ type: 'room', settings: { rooms: one() } }],
      })
      const { id, version } = widgets[0]!
      // One that a later version would refuse
      const old = JSON.stringify({ format: 'botdeck-home/1', rooms: [{ name: 'Old' }] })
      await testEnv.DB.prepare(
        "UPDATE widgets SET data = json_set(data, '$.settings.rooms', ?) WHERE id = ?",
      )
        .bind(old, id)
        .run()
      type Changed = { widget: { version: number; settings: { rooms: string; time: string } } }
      const named = await ok<Changed>('widget_update', { id, version, title: 'Home' })
      const lit = await ok<Changed>('widget_update', {
        id,
        version: named.widget.version,
        settings: { rooms: old, time: 'day' },
      })
      expect(lit.widget.settings).toMatchObject({ rooms: old, time: 'day' })
      const again = { id, version: lit.widget.version, settings: { rooms: `${old} ` } }
      await refused('widget_update', again, 400, /Old/)
    })

    it('tells an agent what could be better, once', async () => {
      type Advised = { widget: { version: number }; advice?: string[] }
      const { id, version } = await add()
      // It works in an armchair, and has no bed.
      const settings = { rooms: one() }
      const dry = await ok<Advised>('widget_update', { id, version, settings, dryRun: true })
      expect(dry.advice?.join(' ')).toMatch(/no desk.*no bed/)
      const { widget, advice } = await ok<Advised>('widget_update', { id, version, settings })
      expect(advice).toEqual(dry.advice)
      const next = { id, version: widget.version, settings: { ...settings, time: 'day' } }
      expect(await ok<Advised>('widget_update', next)).not.toHaveProperty('advice')
      const added = await ok<Advised>('widgets_add', { widgets: [{ type: 'room', settings }] })
      expect(added.advice).toEqual(dry.advice)
      const usual = await ok<Advised>('widgets_add', { widgets: [{ type: 'room', settings: {} }] })
      expect(usual).not.toHaveProperty('advice')
    })

    it('counts a file without the spaces that it is laid out with', async () => {
      const laidOut = JSON.stringify(one()).replaceAll(',', `,${' '.repeat(14_000)}`)
      expect(laidOut.length).toBeGreaterThan(50_000)
      await ok('widgets_add', { widgets: [{ type: 'room', settings: { rooms: laidOut } }] })
      const long = { ...one(), extra: 'x'.repeat(50_000) }
      const body = { widgets: [{ type: 'room', settings: { rooms: JSON.stringify(long) } }] }
      await refused('widgets_add', body, 400, /The most is 50000 letters, without spaces/)
    })
  })
})
