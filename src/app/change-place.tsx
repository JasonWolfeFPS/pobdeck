import { SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import { useDeck, type ScreenPlace } from './deck.js'
import { t } from './language.js'
import { LazyDialog, lazyView } from './lazy.js'

const PlaceDialog = lazyView(() => import('./place-dialog.js').then((module) => module.PlaceDialog))

/** The button in the header of a place that was added, for what it shows and what it is called. */
export function ChangePlace({ place }: { place: ScreenPlace }) {
  const { settings } = useDeck()
  const [open, setOpen] = useState(false)
  const saved = settings?.places.find(({ id }) => id === place.id)
  if (place.usual || !saved) return null
  return (
    <>
      <button
        type="button"
        className="pds-button pds-icon-button"
        aria-label={t('Change this place')}
        title={t('Change this place')}
        onClick={() => setOpen(true)}
      >
        <SlidersHorizontal aria-hidden="true" />
      </button>
      {open && (
        <LazyDialog onClose={() => setOpen(false)}>
          <PlaceDialog place={saved} onClose={() => setOpen(false)} />
        </LazyDialog>
      )}
    </>
  )
}
