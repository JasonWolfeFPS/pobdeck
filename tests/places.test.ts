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
