import { useEffect, useState, type ComponentType, type ReactNode } from 'react'
import { Boundary } from './boundary.js'
import { Dialog } from './dialog.js'
import { t } from './language.js'

const loaders = new Set<() => Promise<unknown>>()

/**
 * Fetches every part that is not here yet, once the page has nothing better to do. Then search is
 * open before the first word is typed, and all of them open without a connection.
 */
export function loadTheRest(): () => void {
  const load = () => {
    // One that fails is asked for again when it is opened.
    for (const loader of loaders) loader().catch(() => {})
  }
  // Safari has no idle callback.
  if (!('requestIdleCallback' in window)) {
    const timer = setTimeout(load, 2000)
    return () => clearTimeout(timer)
  }
  const id = requestIdleCallback(load, { timeout: 5000 })
  return () => cancelIdleCallback(id)
}

/**
 * A component that is fetched when it is first shown, or by `loadTheRest` before that. Once here, it
 * is drawn at once, so nothing typed is lost. React's own `lazy` always waits a moment, and keeps a
 * failure for good. Here the error goes to the `Boundary`, and trying again fetches it again.
 */
export function lazyView<Props extends object>(
  load: () => Promise<ComponentType<Props>>,
  waiting: () => ReactNode = () => null,
): (props: Props) => ReactNode {
  let here: ComponentType<Props> | null = null
  const fetchIt = async () => (here ??= await load())
  loaders.add(fetchIt)
  return function LazyView(props: Props) {
    const [View, setView] = useState(() => here)
    const [error, setError] = useState<Error | null>(null)
    useEffect(() => {
      if (View) return
      let current = true
      fetchIt().then(
        (found) => current && setView(() => found),
        (failure: Error) => {
          console.error('Could not load part of the page', failure)
          if (current) setError(failure)
        },
      )
      return () => {
        current = false
      }
    }, [View])
    if (error) throw error
    return View ? <View {...props} /> : waiting()
  }
}

const Loading = () => <p className="pds-hint">{t('Loading…')}</p>

/** A page that is fetched when it is first shown. */
export const lazyScreen = <Props extends object>(load: () => Promise<ComponentType<Props>>) =>
  lazyView(load, Loading)

/** Keeps a lazy dialog inside a fallback boundary that can retry or close if loading fails. */
export function LazyDialog({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const [attempt, setAttempt] = useState(0)
  return (
    <Boundary
      key={attempt}
      fallback={
        <Dialog title={t('Could not open this')} onClose={onClose}>
          {() => (
            <div className="grid justify-items-start gap-3" role="alert">
              <p>{t('Something went wrong here. The rest of the deck still works.')}</p>
              <button
                type="button"
                className="pds-button pds-button-sm"
                onClick={() => setAttempt((count) => count + 1)}
              >
                {t('Try again')}
              </button>
            </div>
          )}
        </Dialog>
      }
    >
      {children}
    </Boundary>
  )
}
