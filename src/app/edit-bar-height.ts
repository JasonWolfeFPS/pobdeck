export const EDIT_BAR_HEIGHT_PROPERTY = '--deck-edit-bar-height'

export interface EditBarElement {
  getBoundingClientRect(): { height: number }
}

export interface StyleTarget {
  setProperty(name: string, value: string): void
  removeProperty(name: string): void
}

export interface EditBarObserver<T extends EditBarElement> {
  observe(target: T): void
  disconnect(): void
}

/**
 * Keeps `--deck-edit-bar-height` in sync with the rendered height of `.deck-edit-bar`, so
 * `scroll-padding-top` keeps focused widget controls clear of the sticky bar.
 */
export function observeEditBarHeight<T extends EditBarElement>(
  bar: T,
  style: StyleTarget,
  Observer?: new (callback: () => void) => EditBarObserver<T>,
): () => void {
  const measure = () => {
    const height = Math.ceil(bar.getBoundingClientRect().height)
    if (height > 0) style.setProperty(EDIT_BAR_HEIGHT_PROPERTY, `${height}px`)
    else style.removeProperty(EDIT_BAR_HEIGHT_PROPERTY)
  }
  measure()
  const observer = Observer ? new Observer(measure) : null
  observer?.observe(bar)
  return () => {
    observer?.disconnect()
    style.removeProperty(EDIT_BAR_HEIGHT_PROPERTY)
  }
}
