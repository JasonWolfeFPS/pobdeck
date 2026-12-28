import { lazy, Suspense, useState, type ComponentProps, type ComponentType, type ReactNode } from 'react'
import { Boundary } from './boundary.js'
import { Dialog } from './dialog.js'
import { t } from './language.js'

/**
 * Loads a component only when it is rendered. If the download fails (such as offline or just after
 * an update), the cached promise is cleared so clicking “Try again” in a `Boundary` fetches anew.
 */
export function lazyView<T extends ComponentType<any>>(
  load: () => Promise<{ default: T }>,
): ComponentType<ComponentProps<T>> {
  let cached: ComponentType<ComponentProps<T>> | null = null
  const make = () =>
    lazy(() =>
      load().catch((error) => {
        console.error('Could not load part of the page', error)
        cached = null
        throw error
      }),
    ) as unknown as ComponentType<ComponentProps<T>>
  return function LazyView(props: ComponentProps<T>) {
    const Component = (cached ??= make())
    return <Component {...props} />
  }
}

/** Keeps a lazy dialog inside a fallback boundary that can retry or close if loading fails. */
export function LazyDialog({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const [attempt, setAttempt] = useState(0)
  return (
    <Boundary
      key={attempt}
      fallback={
        <Dialog title={t('Close')} onClose={onClose}>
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
      <Suspense fallback={null}>{children}</Suspense>
    </Boundary>
  )
}
