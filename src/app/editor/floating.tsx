import { useEffect, useRef, type ReactNode } from 'react'
import { placeBeside } from '../menu.js'

/**
 * Something beside the text it belongs to. The top layer keeps it from being cut off by the widget
 * or dialog around the editor.
 */
export function Floating({
  at,
  above = false,
  label,
  onLeave,
  restoreFocus,
  closeOnFocusOut = true,
  children,
}: {
  at: () => DOMRect
  above?: boolean
  label: string
  /** Called when something else is pressed, Escape is pressed, or focus leaves the popover. */
  onLeave?: () => void
  /** Called after Escape closes the popover, to return focus where it belongs. */
  restoreFocus?: () => void
  /** Whether moving keyboard focus outside the popover calls onLeave. */
  closeOnFocusOut?: boolean
  children: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const place = useRef(at)
  const leave = useRef(onLeave)
  const restore = useRef(restoreFocus)
  const dismissOnFocusOut = useRef(closeOnFocusOut)
  useEffect(() => {
    place.current = at
    leave.current = onLeave
    restore.current = restoreFocus
    dismissOnFocusOut.current = closeOnFocusOut
  })
  useEffect(() => {
    const element = box.current!
    element.showPopover()
    const move = () => placeBeside(element, place.current(), 8, above)
    move()
    const size = new ResizeObserver(move)
    size.observe(element)
    const press = (event: PointerEvent) => {
      if (!element.contains(event.target as Node)) leave.current?.()
    }
    const keyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      leave.current?.()
      restore.current?.()
    }
    const focusOut = (event: FocusEvent) => {
      if (!dismissOnFocusOut.current) return
      const next = event.relatedTarget
      if (next instanceof Node ? !element.contains(next) : document.hasFocus()) leave.current?.()
    }
    window.addEventListener('scroll', move, { capture: true, passive: true })
    document.addEventListener('pointerdown', press)
    document.addEventListener('keydown', keyDown, true)
    element.addEventListener('focusout', focusOut)
    return () => {
      size.disconnect()
      window.removeEventListener('scroll', move, { capture: true })
      document.removeEventListener('pointerdown', press)
      document.removeEventListener('keydown', keyDown, true)
      element.removeEventListener('focusout', focusOut)
    }
  }, [above])
  return (
    <div
      ref={box}
      popover="manual"
      role="group"
      aria-label={label}
      tabIndex={-1}
      className="deck-floating"
    >
      {children}
    </div>
  )
}
