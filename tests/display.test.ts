import { describe, expect, it } from 'vitest'
import { dashboardAt, displayOf } from '../src/shared/display.js'
import { commands } from '../src/worker/commands/index.js'

const HOME = { id: 'home' }
const KITCHEN = { id: '2f1c0a52-7d3e-4a51-9a53-0c1f6f1a2b3c' }
const at = (hash: string) => dashboardAt(hash, [HOME, KITCHEN])

describe('the address of a dashboard', () => {
  it('opens it as it always did', () => {
    expect(at(KITCHEN.id)).toEqual({ dashboard: KITCHEN, onDisplay: null })
    expect(at('home')).toEqual({ dashboard: HOME, onDisplay: null })
  })

  it('opens the first one if there is none, or it is not there', () => {
    for (const hash of ['', 'deleted', '/nowhere', '/', '/display']) {
      expect(at(hash)).toEqual({ dashboard: HOME, onDisplay: null })
    }
  })

  it('puts it on display with /display after it', () => {
    expect(at(displayOf(KITCHEN.id))).toEqual({ dashboard: KITCHEN, onDisplay: KITCHEN.id })
    expect(at('home/display')).toEqual({ dashboard: HOME, onDisplay: 'home' })
  })

  it('never puts another on display in place of one that is not there', () => {
    expect(at('deleted/display')).toEqual({ dashboard: undefined, onDisplay: 'deleted' })
  })

  it('leaves the display mode of notes alone', () => {
    for (const hash of ['/notes/some-note/display', '/place-recipes/some-note/display']) {
      expect(at(hash).onDisplay).toBeNull()
    }
  })

  it('shows nothing until the deck is here', () => {
    expect(dashboardAt('', [])).toEqual({ dashboard: undefined, onDisplay: null })
  })
})

it('tells agents the address of a dashboard on display', () => {
  const edit = commands.find(({ name }) => name === 'dashboard_edit')
  expect(edit?.description).toContain(displayOf('#its-id'))
})
