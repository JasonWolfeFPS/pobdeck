import { describe, expect, it } from 'vitest'
import { orderPlaces, reorderWithin } from '../src/shared/pages.js'
import { ok, refused } from './helpers.js'

interface Place {
  id: string
  page: string
  name?: string
  icon?: string
  shown: boolean
  settings: Record<string, unknown>
}
interface Settings {
  version: number
  pages: { page: string; shown: boolean }[]
  dashboardOrder: string[]
  placeOrder: string[]
  places: Place[]
}

const read = async () => (await ok<{ settings: Settings }>('deck_overview', {})).settings
const update = (version: number, changes: object) =>
  ok<{ activityId: string; settings: Settings }>('settings_update', { version, ...changes })
const addDashboard = async (name: string) =>
  (await ok<{ dashboard: { id: string } }>('dashboard_edit', { action: 'add', name })).dashboard.id
const addRecipes = async (version: number) =>
  (
    await update(version, {
      places: [
        { page: 'notes', name: 'Recipes', settings: { tag: 'some-tag', add: 'New recipe' } },
      ],
    })
  ).settings.places.at(-1)!

describe('the order of places', () => {
  it('starts with dashboards, then pages, then History and Settings', () => {
    expect(orderPlaces([], ['a', 'b'], ['notes'])).toEqual([
      'a',
      'b',
      'notes',
      'history',
      'settings',
    ])
  })

  it('puts one that was never placed after the last of its kind', () => {
    const order = orderPlaces(['notes', 'a', 'history'], ['a', 'b'], ['notes', 'place-1'])
    expect(order).toEqual(['notes', 'place-1', 'a', 'b', 'history', 'settings'])
    expect(orderPlaces(['settings'], ['a'], ['notes'])).toEqual([
      'a',
      'notes',
      'settings',
      'history',
    ])
  })

  it('moves one kind without moving what is between them', () => {
    expect(reorderWithin(['x', 'a', 'y', 'b'], ['b', 'a', 'c'])).toEqual(['x', 'b', 'y', 'a', 'c'])
    expect(reorderWithin([], ['a'])).toEqual([])
  })
})

describe('the side bar', () => {
  it('has one order, and the two older lists stay in step with it', async () => {
    const work = await addDashboard('Work')
    expect(await read()).toMatchObject({ placeOrder: [] })
    await update(1, { placeOrder: ['notes', work, 'settings', 'home'] })
    const placed = await read()
    expect(placed.placeOrder).toEqual([
      'notes',
      work,
      'settings',
      'home',
      'calendar',
      'tasks',
      'habits',
      'tracker',
      'images',
      'history',
    ])
    expect(placed.dashboardOrder).toEqual([work, 'home'])
    expect(placed.pages.map(({ page }) => page).slice(0, 3)).toEqual(['notes', 'calendar', 'tasks'])
    // The first dashboard is the one that opens, wherever it is among the places.
    const { dashboards } = await ok<{ dashboards: { id: string }[] }>('deck_overview', {})
    expect(dashboards.map(({ id }) => id)).toEqual([work, 'home'])
  })

  it('still takes what agents sent before there were places', async () => {
    const work = await addDashboard('Work')
    await update(1, { placeOrder: ['notes', work, 'settings', 'home'] })
    await update(2, { dashboardOrder: ['home'] })
    expect((await read()).placeOrder.slice(0, 4)).toEqual(['notes', 'home', 'settings', work])
    await update(3, { pages: [{ page: 'images', shown: false }] })
    const { placeOrder, places } = await read()
    expect(placeOrder).toEqual([
      'images',
      'home',
      'settings',
      work,
      'notes',
      'calendar',
      'tasks',
      'habits',
      'tracker',
      'history',
    ])
    expect(places.find(({ id }) => id === 'images')).toMatchObject({ shown: false })
  })

  it('refuses two orders at once, and what is not there', async () => {
    const both = { placeOrder: ['tasks'], dashboardOrder: ['home'] }
    await refused('settings_update', { version: 1, ...both }, 400, /Send placeOrder alone/)
    await refused('settings_update', { version: 1, placeOrder: ['nowhere'] }, 404, /nowhere/)
  })

  it('keeps the place of a dashboard that is in the trash', async () => {
    const work = await addDashboard('Work')
    await update(1, { placeOrder: ['tasks', work] })
    await ok('dashboard_edit', { action: 'delete', id: work, version: 1 })
    await refused('settings_update', { version: 2, placeOrder: [work] }, 409, /trash/)
    await update(2, { placeOrder: ['notes'] })
    await ok('trash_restore', { type: 'dashboard', id: work })
    expect((await read()).placeOrder.slice(0, 3)).toEqual(['notes', 'tasks', work])
  })
})

describe('places', () => {
  it('are the pages until some are added, changed and removed', async () => {
    expect((await read()).places.map(({ id }) => id)).toEqual([
      'calendar',
      'tasks',
      'notes',
      'habits',
      'tracker',
      'images',
    ])
    const recipes = await addRecipes(1)
    expect(recipes.id).toMatch(/^place-/)
    expect(recipes).toMatchObject({
      page: 'notes',
      name: 'Recipes',
      shown: true,
      settings: { tag: 'some-tag', parent: '', view: 'cards', sort: 'title', add: 'New recipe' },
    })

    // Only what is sent changes.
    const change = { id: recipes.id, name: 'Cooking', settings: { view: 'list' } }
    await update(2, { places: [change], placeOrder: [recipes.id] })
    const changed = await read()
    expect(changed.placeOrder[0]).toBe(recipes.id)
    expect(changed.places.at(-1)).toMatchObject({
      name: 'Cooking',
      settings: { tag: 'some-tag', view: 'list', add: 'New recipe' },
    })

    const { activityId } = await update(3, { places: [{ id: recipes.id, remove: true }] })
    const removed = await read()
    expect(removed.places).toHaveLength(6)
    expect(removed.placeOrder).not.toContain(recipes.id)
    await ok('undo', { activityId })
    const back = await read()
    expect(back.places.at(-1)).toMatchObject({ id: recipes.id, name: 'Cooking' })
    expect(back.placeOrder[0]).toBe(recipes.id)
  })

  it('can show the same page several times', async () => {
    const { settings } = await update(1, {
      places: [
        { page: 'tasks', name: 'Work', settings: { category: 'work', view: 'board' } },
        { page: 'tasks', name: 'Home', settings: { category: 'home' } },
      ],
    })
    expect(settings.places.slice(-2)).toMatchObject([
      { page: 'tasks', name: 'Work', settings: { category: 'work', view: 'board' } },
      { page: 'tasks', name: 'Home', settings: { category: 'home', view: 'list' } },
    ])
    expect(settings.places[1]).toMatchObject({ id: 'tasks', settings: {} })
  })

  it('give a usual page another name and icon, and leave it out', async () => {
    const habits = async () => (await read()).places.find(({ id }) => id === 'habits')!
    const change = { id: 'habits', name: 'Rituals', icon: 'flame', shown: false }
    await update(1, { places: [change] })
    expect(await habits()).toMatchObject(change)
    expect((await read()).pages).toContainEqual({ page: 'habits', shown: false })
    await update(2, { places: [{ id: 'habits', name: null, shown: true }] })
    expect(await habits()).toMatchObject({ icon: 'flame', shown: true })
    expect(await habits()).not.toHaveProperty('name')
  })

  it('are checked before they are saved', async () => {
    const refuse = (place: object, status: number, message: RegExp) =>
      refused('settings_update', { version: 1, places: [place] }, status, message)
    await refuse({ page: 'habits', name: 'Mine' }, 400, /only be in the side bar once/)
    await refuse({ page: 'notes' }, 400, /page and a name/)
    await refuse({ page: 'notes', name: 'x', settings: { colour: 'red' } }, 400, /not valid/)
    await refuse({ id: 'notes', remove: true }, 400, /usual page/)
    await refuse({ id: 'notes', settings: { tag: 'x' } }, 400, /usual page/)
    await refuse({ id: 'place-gone', name: 'x' }, 404, /no place/)
    const recipes = await addRecipes(1)
    const moved = { id: recipes.id, page: 'tasks' }
    await refused('settings_update', { version: 2, places: [moved] }, 400, /cannot change/)
  })
})

describe('pages that can be added', () => {
  interface Listed {
    places?: { page: string; settings: { properties: Record<string, { title?: string }> } }[]
  }

  it('are listed with their settings, unless their module is off', async () => {
    const { places = [] } = await ok<Listed>('widget_types', {})
    expect(places.map(({ page }) => page).sort()).toEqual(['notes', 'tasks'])
    for (const { settings } of places) {
      for (const field of Object.values(settings.properties)) expect(field.title).toBeTruthy()
    }
    expect(await ok<Listed>('widget_types', { type: 'text' })).not.toHaveProperty('places')
    await update(1, { modulesOff: ['notes'] })
    expect((await ok<Listed>('widget_types', {})).places).toMatchObject([{ page: 'tasks' }])
  })
})
