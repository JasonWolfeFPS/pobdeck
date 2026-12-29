import { useState } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useCollectionLook } from '../src/modules/notes/collection-look.js'

type Look = ReturnType<typeof useCollectionLook>
interface Step {
  id?: string
  settings: Record<string, unknown>
  /** What the owner then does with the buttons on the page. */
  act?: (look: Look) => void
}

/**
 * Shows one collection as its settings change, and gives what each step looked like. React draws
 * again with the same state when it is set while drawing, so the page is never reloaded here.
 */
function looksOf(steps: Step[]) {
  const seen: [string, string][] = []
  function Collection() {
    const [at, setAt] = useState(0)
    const [acted, setActed] = useState(-1)
    const { id = 'place-1', settings, act } = steps[at]!
    const look = useCollectionLook({ id, settings })
    if (act && acted < at) {
      act(look)
      setActed(at)
    } else {
      seen[at] = [look.mode, look.sort]
      if (at < steps.length - 1) setAt(at + 1)
    }
    return null
  }
  renderToStaticMarkup(<Collection />)
  return seen
}

const cards = { view: 'cards', sort: 'title' }
const list = { view: 'list', sort: 'created' }

describe('what a collection opens as', () => {
  beforeEach(() => {
    const kept = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('changes at once when “Opens as” and “Order” do, without a reload', () => {
    expect(looksOf([{ settings: cards }, { settings: list }, { settings: cards }])).toEqual([
      ['cards', 'title'],
      ['list', 'created'],
      ['cards', 'title'],
    ])
  })

  it('changes even if the owner had chosen another look with the buttons', () => {
    const choose = (look: Look) => {
      look.setMode('list')
      look.setSort('changed')
    }
    const newest = { view: 'cards', sort: 'created' }
    expect(looksOf([{ settings: cards, act: choose }, { settings: newest }])).toEqual([
      ['list', 'changed'],
      // “Order” was changed, so it counts. “Opens as” was not, so the owner's choice stays.
      ['list', 'created'],
    ])
  })

  it('remembers a choice for the next visit, for that place only', () => {
    looksOf([{ settings: cards, act: ({ setMode }) => setMode('list') }])
    expect(looksOf([{ settings: cards }, { id: 'place-2', settings: cards }])).toEqual([
      ['list', 'title'],
      ['cards', 'title'],
    ])
  })
})
