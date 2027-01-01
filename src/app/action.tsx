import { useState } from 'react'
import { translate } from './language.js'

let running = 0
const waiting = new Set<() => void>()

/** True while anything is being saved, which is when buttons are switched off. */
export const isSaving = () => running > 0
/** Tells of each time that the last of what was being saved is done. Returns what stops it. */
export function onSaved(tell: () => void) {
  waiting.add(tell)
  return () => void waiting.delete(tell)
}

/** Runs one command at a time and keeps its error, for buttons and forms. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  /** False if it failed. */
  async function run(action: () => Promise<unknown>): Promise<boolean> {
    running++
    setBusy(true)
    setError(null)
    try {
      await action()
      return true
    } catch (failure) {
      // Whatever came from the deck is translated already, which this leaves as it is.
      setError(translate((failure as Error).message))
      return false
    } finally {
      running--
      setBusy(false)
      if (!running) for (const tell of waiting) tell()
    }
  }
  return { busy, error, run }
}

export function ErrorMessage({ error }: { error: string | null }) {
  return error === null ? null : (
    <p className="pds-alert pds-tone-destructive" role="alert">
      {error}
    </p>
  )
}
