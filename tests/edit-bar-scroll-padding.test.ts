import { describe, expect, it } from 'vitest'
import { EDIT_BAR_HEIGHT_PROPERTY, observeEditBarHeight } from '../src/app/edit-bar-height.js'

function createStyleTarget() {
  const properties = new Map<string, string>()
  return {
    properties,
    style: {
      setProperty: (name: string, value: string) => {
        properties.set(name, value)
      },
      removeProperty: (name: string) => {
        properties.delete(name)
      },
    },
  }
}

describe('observeEditBarHeight', () => {
  it('syncs the measured bar height to --deck-edit-bar-height and cleans up on exit', () => {
    let height = 104.2
    const bar = { getBoundingClientRect: () => ({ height }) }
    const { properties, style } = createStyleTarget()

    let triggerResize: (() => void) | undefined
    let observed: unknown
    let disconnected = false
    class FakeResizeObserver {
      constructor(callback: () => void) {
        triggerResize = callback
      }
      observe(target: unknown) {
        observed = target
      }
      disconnect() {
        disconnected = true
      }
    }

    const stop = observeEditBarHeight(bar, style, FakeResizeObserver)
    expect(observed).toBe(bar)
    expect(properties.get(EDIT_BAR_HEIGHT_PROPERTY)).toBe('105px')

    // Wrapping onto multiple lines at narrower widths updates the custom property dynamically.
    height = 148.6
    triggerResize?.()
    expect(properties.get(EDIT_BAR_HEIGHT_PROPERTY)).toBe('149px')

    // Exiting edit mode or unmounting disconnects the observer and removes the property.
    stop()
    expect(disconnected).toBe(true)
    expect(properties.has(EDIT_BAR_HEIGHT_PROPERTY)).toBe(false)
  })

  it('removes the property when height is zero and works without ResizeObserver', () => {
    let height = 96
    const bar = { getBoundingClientRect: () => ({ height }) }
    const { properties, style } = createStyleTarget()

    const stop = observeEditBarHeight(bar, style)
    expect(properties.get(EDIT_BAR_HEIGHT_PROPERTY)).toBe('96px')
    stop()
    expect(properties.has(EDIT_BAR_HEIGHT_PROPERTY)).toBe(false)

    height = 0
    const stopZero = observeEditBarHeight(bar, style)
    expect(properties.has(EDIT_BAR_HEIGHT_PROPERTY)).toBe(false)
    stopZero()
  })
})
