import { describe, expect, it } from 'vitest'
import { contrast } from '../src/shared/theme.js'
import { MAX_THEMES } from '../src/worker/commands/themes.js'
import { ok, refused, testEnv } from './helpers.js'

const light = {
  background: '#f2f7f2',
  surface: '#ffffff',
  panel: '#dcebdc',
  text: '#14291a',
  secondaryText: '#3f5a46',
  primary: '#1f6b3a',
  primaryText: '#ffffff',
  border: '#c5d6c8',
}
const dark = {
  background: '#0c1810',
  surface: '#13241a',
  panel: '#1f3a29',
  text: '#eef6ef',
  secondaryText: '#b4c9b9',
  primary: '#7fd69b',
  primaryText: '#0c1810',
  border: '#2f4d3a',
}
const forest = { name: 'Forest', light, dark }

interface Theme {
  id: string
  name: string
  version: number
  light: typeof light
}
const add = async () =>
  (await ok<{ theme: Theme }>('theme_edit', { action: 'add', ...forest })).theme
const deck = () =>
  ok<{ settings: { theme: string; appearance: string }; theme: Theme }>('deck_overview', {})

it('measures contrast as WCAG does', () => {
  expect(contrast('#000000', '#ffffff')).toBeCloseTo(21)
  expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2)
})

describe('themes', () => {
  it('start with the built-in ones', async () => {
    expect(await deck()).toMatchObject({ settings: { theme: 'fun' }, theme: { name: 'Fun' } })
    expect(await ok('themes_list', {})).toEqual({
      themes: [
        { id: 'fun', name: 'Fun', builtIn: true },
        { id: 'corporate', name: 'Corporate', builtIn: true },
      ],
    })
  })

  it('can be added, used and edited, keeping the appearance', async () => {
    const theme = await add()
    expect((await deck()).settings.theme).toBe('fun')
    await ok('settings_update', { version: 1, appearance: 'dark' })
    await ok('settings_update', { version: 2, theme: theme.id })
    await ok('theme_edit', {
      action: 'update',
      id: theme.id,
      version: 1,
      light: { border: '#ABCDEF' },
    })
    expect(await deck()).toMatchObject({
      settings: { appearance: 'dark' },
      theme: { name: 'Forest', corners: 'round', light: { ...light, border: '#abcdef' }, dark },
    })
  })

  it('are refused when something would be hard to see', async () => {
    const pale = { ...forest, light: { ...light, secondaryText: '#b0b0b0' } }
    await refused(
      'theme_edit',
      { action: 'add', ...pale },
      400,
      /light: secondaryText on background/,
    )
    await refused('theme_edit', { action: 'add', name: 'X', light }, 400, /needs: dark/)
    const theme = await add()
    const change = { id: theme.id, version: 1, dark: { primaryText: '#ffffff' } }
    await refused(
      'theme_edit',
      { action: 'update', ...change },
      400,
      /dark: primaryText on primary/,
    )
  })

  it('requires 4.5:1 contrast for primary on background, surface and panel', async () => {
    // Between 3:1 and 4.5:1 against all three light surfaces (would pass 3:1, must fail 4.5:1).
    await refused(
      'theme_edit',
      {
        action: 'add',
        ...forest,
        light: { ...light, primary: '#3d8b58', primaryText: '#000000' },
      },
      400,
      /light: primary on background .* needs 4\.5\..*light: primary on surface .* needs 4\.5\..*light: primary on panel .* needs 4\.5\./,
    )

    // Passes 4.5:1 on light background and surface, but fails on light panel (~3.99:1).
    await refused(
      'theme_edit',
      {
        action: 'add',
        ...forest,
        light: { ...light, primary: '#2d7f4b', primaryText: '#ffffff' },
      },
      400,
      /light: primary on panel .* needs 4\.5\./,
    )

    // Between 3:1 and 4.5:1 against dark background, surface and panel.
    await refused(
      'theme_edit',
      {
        action: 'add',
        ...forest,
        dark: { ...dark, primary: '#3e8256', primaryText: '#ffffff' },
      },
      400,
      /dark: primary on background .* needs 4\.5\..*dark: primary on surface .* needs 4\.5\..*dark: primary on panel .* needs 4\.5\./,
    )

    // Passes 4.5:1 on dark background and surface, but fails on dark panel (~3.93:1).
    await refused(
      'theme_edit',
      {
        action: 'add',
        ...forest,
        dark: { ...dark, primary: '#56a070', primaryText: '#0c1810' },
      },
      400,
      /dark: primary on panel .* needs 4\.5\./,
    )

    // Compliant primary colours (>= 4.5:1 on background, surface and panel) are accepted.
    const compliant = await ok<{ theme: Theme }>('theme_edit', {
      action: 'add',
      ...forest,
      light: { ...light, primary: '#237341', primaryText: '#ffffff' },
      dark: { ...dark, primary: '#65b07f', primaryText: '#0c1810' },
    })
    expect(compliant.theme.light.primary).toBe('#237341')
  })

  it('lets a theme from before the stricter rule change in other ways', async () => {
    const { theme } = await ok<{ theme: Theme }>('theme_edit', { action: 'add', ...forest })
    const old = {
      ...forest,
      corners: 'round',
      light: { ...light, primary: '#3d8b58', primaryText: '#000000' },
    }
    await testEnv.DB.prepare('UPDATE themes SET data = ?1 WHERE id = ?2')
      .bind(JSON.stringify(old), theme.id)
      .run()
    const edit = (version: number, changes: object) => ({
      action: 'update',
      id: theme.id,
      version,
      ...changes,
    })
    const renamed = await ok<{ theme: Theme }>('theme_edit', edit(1, { name: 'Wood' }))
    expect(renamed.theme.light.primary).toBe('#3d8b58')
    // Colours that are changed have to be easy to see.
    const pale = edit(2, { light: { primary: '#3e8b58' } })
    await refused('theme_edit', pale, 400, /light: primary on background/)
  })

  it.each(['red', '#fff', 'url(https://evil.example)', '#00000000'])(
    'refuse %s as a colour',
    async (border) => {
      await refused(
        'theme_edit',
        { action: 'add', ...forest, light: { ...light, border } },
        400,
        /#1a2b3c/,
      )
    },
  )

  it('are deleted and restored when nothing uses them, up to the limit', async () => {
    const edit = (input: object) => ok<{ theme: Theme; activityId: string }>('theme_edit', input)
    const { id } = (await edit({ action: 'add', ...forest })).theme
    const all = async () => (await ok<{ themes: Theme[] }>('themes_list', {})).themes
    const isThere = async () => (await all()).some((theme) => theme.id === id)
    await refused('theme_edit', { action: 'delete', id, version: 2 }, 409, /version 1/)
    const { activityId } = await edit({ action: 'delete', id, version: 1 })
    expect(await isThere()).toBe(false)
    await ok('undo', { activityId })
    expect(await isThere()).toBe(true)
    await edit({ action: 'delete', id, version: 3 })

    let last = ''
    for (let count = 0; count < MAX_THEMES; count++) {
      last = (await edit({ action: 'add', ...forest })).theme.id
    }
    await refused('trash_restore', { type: 'theme', id }, 409, /holds up to/)
    await edit({ action: 'delete', id: last, version: 1 })
    await ok('trash_restore', { type: 'theme', id })
    expect(await isThere()).toBe(true)
  })

  it('cannot be deleted while in use, and Fun takes over if one goes', async () => {
    const added = await ok<{ theme: Theme; activityId: string }>('theme_edit', {
      action: 'add',
      ...forest,
    })
    const { id } = added.theme
    await ok('settings_update', { version: 1, theme: id })
    await refused('theme_edit', { action: 'delete', id, version: 1 }, 409, /is using/)
    await refused('settings_update', { version: 2, theme: 'nope' }, 404, /no theme/)
    await refused(
      'theme_edit',
      { action: 'update', id: 'fun', version: 1, name: 'x' },
      409,
      /Built-in/,
    )
    await ok('undo', { activityId: added.activityId })
    expect((await deck()).theme.id).toBe('fun')
  })
})
