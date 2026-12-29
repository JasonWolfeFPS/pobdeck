import { ArrowDown, ArrowUp, Copy, Eye, EyeOff, Pencil, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { PLACE_ID, type PagePlace } from '../shared/pages.js'
import type { Settings } from './api.js'
import { useDeck } from './deck.js'
import { t } from './language.js'
import { LazyDialog, lazyView } from './lazy.js'
import { allPlaces, type Place } from './places.js'

const PlaceDialog = lazyView(() => import('./place-dialog.js').then((module) => module.PlaceDialog))

/** Everything in the side bar, in one order: dashboards, pages, added places, History and Settings. */
export function SideBarSettings({
  values,
  save,
}: {
  values: Settings
  /** `input` is what to send, if that is not the same as what changes here. */
  save: (values: Partial<Settings>, input?: object) => void
}) {
  const { dashboards } = useDeck()
  const [open, setOpen] = useState<{ place?: PagePlace; copy?: PagePlace } | null>(null)
  const [moved, setMoved] = useState('')
  const add = useRef<HTMLButtonElement>(null)
  const edited = useRef<string | null>(null)
  const close = () => setOpen(null)
  // The button that opened the dialog goes with its place if that was removed.
  useEffect(() => {
    if (open || edited.current === null) return
    if (values.places.some(({ id }) => id === edited.current)) return
    edited.current = null
    if (document.activeElement === document.body) add.current?.focus()
  }, [open, values.places])
  const all = allPlaces(dashboards, values)
  const off = new Set<string>(values.modulesOff)
  const listed = all.filter(({ page }) => !page || !off.has(page.saved.page))

  function move(index: number, by: 1 | -1) {
    const { id, label } = listed[index]!
    const place = t('{shown} of {total}.', { shown: index + by + 1, total: listed.length })
    setMoved(`${label}: ${place}`)
    const next = listed[index + by]!.id
    // Those of modules that are off are not listed, and stay where they are.
    const order = all.map((place) => place.id).filter((other) => other !== id)
    order.splice(order.indexOf(next) + (by > 0 ? 1 : 0), 0, id)
    save({ placeOrder: order })
  }
  function show({ id, shown }: Place) {
    const places = values.places.map((place) =>
      place.id === id ? { ...place, shown: !shown } : place,
    )
    save({ places }, { places: [{ id, shown: !shown }] })
  }

  return (
    <section className="pds-card pds-card-lg" aria-labelledby="settings-side-bar">
      <h2 id="settings-side-bar" className="pds-card-title">
        {t('Side bar')}
      </h2>
      <p className="pds-hint">
        {t(
          'The first dashboard opens with the deck, wherever it is in this list. On a phone, the first four places are always in reach, and the others are under More.',
        )}
      </p>
      <ul className="deck-page-choices">
        {listed.map((place, index) => (
          <li key={place.id} data-left-out={!place.shown || undefined}>
            <span className="deck-place-name">
              <span aria-hidden="true" className="pds-nav-icon">
                {place.icon}
              </span>
              {place.label}
            </span>
            {place.page && (
              <PageButtons
                name={place.label}
                shown={place.shown}
                canCopy={place.id.startsWith(PLACE_ID)}
                onShow={() => show(place)}
                onEdit={() => {
                  edited.current = place.id
                  setOpen({ place: place.page!.saved })
                }}
                onCopy={() => setOpen({ copy: place.page!.saved })}
              />
            )}
            <MoveButtons
              name={place.label}
              index={index}
              count={listed.length}
              move={(by) => move(index, by)}
            />
          </li>
        ))}
      </ul>
      <p className="sr-only" role="status">
        {moved}
      </p>
      <button
        ref={add}
        type="button"
        className="pds-button pds-button-outline mt-3"
        onClick={() => setOpen({})}
      >
        <Plus aria-hidden="true" />
        {t('Add a place')}
      </button>
      <p className="pds-hint mt-3">
        {t(
          'A place can show part of a page, such as the notes with one tag or the tasks for work.',
        )}
      </p>
      {open && (
        <LazyDialog onClose={close}>
          <PlaceDialog {...open} onClose={close} />
        </LazyDialog>
      )}
    </section>
  )
}

function PageButtons({
  name,
  shown,
  canCopy,
  onShow,
  onEdit,
  onCopy,
}: {
  name: string
  shown: boolean
  canCopy: boolean
  onShow: () => void
  onEdit: () => void
  onCopy: () => void
}) {
  const visibility = t(shown ? 'Leave {name} out of the side bar' : 'Show {name} in the side bar', {
    name,
  })
  return (
    <>
      <button
        type="button"
        className="pds-button pds-button-sm pds-icon-button"
        aria-label={visibility}
        title={visibility}
        onClick={onShow}
      >
        {shown ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
      </button>
      {canCopy && (
        <button
          type="button"
          className="pds-button pds-button-sm pds-icon-button"
          aria-label={t('Duplicate {name}', { name })}
          title={t('Duplicate {name}', { name })}
          onClick={onCopy}
        >
          <Copy aria-hidden="true" />
        </button>
      )}
      <button
        type="button"
        className="pds-button pds-button-sm pds-icon-button"
        aria-label={t('Edit {name}', { name })}
        title={t('Edit {name}', { name })}
        onClick={onEdit}
      >
        <Pencil aria-hidden="true" />
      </button>
    </>
  )
}

function MoveButtons({
  name,
  index,
  count,
  move,
}: {
  name: string
  index: number
  count: number
  move: (by: 1 | -1) => void
}) {
  return (
    <>
      <button
        type="button"
        className="pds-button pds-button-sm pds-icon-button"
        aria-label={t('Move {name} up', { name })}
        // Not disabled, so that focus stays when something reaches the end.
        aria-disabled={index === 0}
        onClick={() => index > 0 && move(-1)}
      >
        <ArrowUp aria-hidden="true" />
      </button>
      <button
        type="button"
        className="pds-button pds-button-sm pds-icon-button"
        aria-label={t('Move {name} down', { name })}
        aria-disabled={index === count - 1}
        onClick={() => index < count - 1 && move(1)}
      >
        <ArrowDown aria-hidden="true" />
      </button>
    </>
  )
}
