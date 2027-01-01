import { useSyncExternalStore } from 'react'

const MINUTE = 60_000
/** With no timer running, a time older than this is not used again. */
const FRESH_MS = 5000

let now = Date.now()
let timer: ReturnType<typeof setInterval> | undefined
const listeners = new Set<() => void>()

function tick() {
  now = Date.now()
  for (const listener of listeners) listener()
}

/** Runs only while something shows the time on a page that can be seen. */
function wake() {
  const wanted = listeners.size > 0 && !document.hidden
  if (wanted === (timer !== undefined)) return
  clearInterval(timer)
  timer = undefined
  if (!wanted) return
  timer = setInterval(tick, MINUTE)
  // It may have been hidden for hours.
  if (Date.now() - now > FRESH_MS) tick()
}

function listen(listener: () => void) {
  if (listeners.size === 0) document.addEventListener('visibilitychange', wake)
  listeners.add(listener)
  wake()
  return () => {
    listeners.delete(listener)
    wake()
    if (listeners.size === 0) document.removeEventListener('visibilitychange', wake)
  }
}

function read() {
  if (timer === undefined && Date.now() - now > FRESH_MS) now = Date.now()
  return now
}

const never = () => () => {}
const nothing = () => 0

/** Now, to the minute. Everything on the page shares one timer. It is 0 unless it is `wanted`. */
export const useMinute = (wanted = true): number =>
  useSyncExternalStore(wanted ? listen : never, wanted ? read : nothing)
