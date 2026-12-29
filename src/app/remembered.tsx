import { useState } from 'react'

function read<Value>(key: string, start: Value): Value {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') ?? start
  } catch {
    return start
  }
}

/** A choice about how a page looks, kept in this browser. It may be lost, so it must not matter. */
export function useRemembered<Value>(name: string, start: Value) {
  const key = `pobdeck:look:${name}`
  const [held, setHeld] = useState(() => ({ key, value: read(key, start) }))
  // Under another name it is another choice, so what was held for the last one does not count.
  const current = held.key === key ? held : { key, value: read(key, start) }
  if (current !== held) setHeld(current)
  const change = (next: Value) => {
    setHeld({ key, value: next })
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      // Only this visit remembers it.
    }
  }
  return [current.value, change] as const
}
