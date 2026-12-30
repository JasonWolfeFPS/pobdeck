import { useLayoutEffect, type RefObject } from 'react'

/**
 * Keeps what has the keyboard from being scrolled under a bar that stays at the top of a box. The
 * bar can wrap, or hold more on some days, so it is measured.
 */
export function useHeadRoom(box: RefObject<HTMLElement | null>, bar: string) {
  useLayoutEffect(() => {
    const scroller = box.current
    const head = scroller?.querySelector<HTMLElement>(bar)
    if (!scroller || !head) return
    const measure = () => {
      scroller.style.scrollPaddingTop = `${Math.ceil(head.getBoundingClientRect().height)}px`
    }
    measure()
    const sizes = new ResizeObserver(measure)
    sizes.observe(head)
    return () => sizes.disconnect()
  }, [box, bar])
}
