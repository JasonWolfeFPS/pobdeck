import { useCallback, useSyncExternalStore } from 'react'

function onHashChange(notify: () => void) {
  window.addEventListener('hashchange', notify)
  return () => window.removeEventListener('hashchange', notify)
}

/** The part of the address after `#`, which names the dashboard or page being shown. */
export const useHash = () => useSyncExternalStore(onHashChange, () => window.location.hash.slice(1))

/** Whether a media query matches, kept up to date. */
export function useMedia(query: string): boolean {
  const subscribe = useCallback(
    (notify: () => void) => {
      const list = window.matchMedia(query)
      list.addEventListener('change', notify)
      return () => list.removeEventListener('change', notify)
    },
    [query],
  )
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches)
}

/** Matches the width at which dashboard.css changes layout. */
export const useIsPhone = () => useMedia('not all and (min-width: 48rem)')

const MINUTE_MS = 60_000
let minuteNow = Date.now()
let minuteTimer: ReturnType<typeof setInterval> | undefined
const minuteListeners = new Set<() => void>()

function emitMinute() {
  minuteNow = Date.now()
  for (const notify of minuteListeners) notify()
}

function startMinuteTimer() {
  if (minuteTimer === undefined && minuteListeners.size > 0 && !document.hidden) {
    minuteTimer = setInterval(emitMinute, MINUTE_MS)
  }
}

function stopMinuteTimer() {
  if (minuteTimer !== undefined) {
    clearInterval(minuteTimer)
    minuteTimer = undefined
  }
}

function onMinuteVisibility() {
  if (document.hidden) {
    stopMinuteTimer()
  } else {
    emitMinute()
    startMinuteTimer()
  }
}

function subscribeMinute(notify: () => void) {
  const first = minuteListeners.size === 0
  minuteListeners.add(notify)
  if (first) {
    minuteNow = Date.now()
    document.addEventListener('visibilitychange', onMinuteVisibility)
    startMinuteTimer()
  }
  return () => {
    minuteListeners.delete(notify)
    if (minuteListeners.size === 0) {
      stopMinuteTimer()
      document.removeEventListener('visibilitychange', onMinuteVisibility)
    }
  }
}

const noSubscribe = () => () => {}
const getMinuteSnapshot = () => minuteNow

/** Shared minute clock that ticks once per minute while visible and refreshes on tab return. */
export const useMinuteClock = (active = true): number =>
  useSyncExternalStore(active ? subscribeMinute : noSubscribe, getMinuteSnapshot)

const SIGNS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const

/** Calls back whenever somebody does something on the page. */
export function onUse(callback: () => void): () => void {
  for (const sign of SIGNS) window.addEventListener(sign, callback, { passive: true })
  return () => {
    for (const sign of SIGNS) window.removeEventListener(sign, callback)
  }
}
