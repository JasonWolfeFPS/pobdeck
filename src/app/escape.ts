import { useEffect, useRef } from 'react'

/**
 * Puts away something that is shown over the page while it is pointed at or has the keyboard. It
 * comes before anything else that Escape does, such as closing a dialog around it.
 */
export function useEscape(on: boolean, away: () => void) {
  const latest = useRef(away)
  useEffect(() => {
    latest.current = away
  })
  useEffect(() => {
    if (!on) return
    const press = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      latest.current()
    }
    window.addEventListener('keydown', press, true)
    return () => window.removeEventListener('keydown', press, true)
  }, [on])
}
