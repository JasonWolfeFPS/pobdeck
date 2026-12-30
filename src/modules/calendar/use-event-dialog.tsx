import { useState } from 'react'
import { LazyDialog, lazyView } from '../../app/lazy.js'
import type { Feed, Shown } from './events.js'

const FeedEventDialog = lazyView(() =>
  import('./event-dialog.js').then((module) => module.FeedEventDialog),
)
/** One of the deck's own events, by its id. */
export const OwnEvent = lazyView(() =>
  import('./event-dialog.js').then((module) => module.OwnEvent),
)

/** Opens an event from any list of them. */
export function useEventDialog(feeds: Feed[]) {
  const [opened, setOpened] = useState<Shown | null>(null)
  const close = () => setOpened(null)
  const dialog = opened && (
    <LazyDialog onClose={close}>
      {opened.id === null ? (
        <FeedEventDialog
          event={opened}
          feed={feeds.find(({ id }) => id === opened.calendar)}
          onClose={close}
        />
      ) : (
        <OwnEvent id={opened.id} occurrence={opened.date} onClose={close} />
      )}
    </LazyDialog>
  )
  return { open: setOpened, dialog }
}
