import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { runCommand } from '../../app/api.js'
import type { SettingEditor } from '../../app/deck.js'
import { currentLanguage, plural, t } from '../../app/language.js'
import { LiveStatus } from '../../app/live-status.js'
import { readPlace } from './places.js'

const PAUSE_MS = 350
type Found = { places: string[] } | { error: string } | null

/** Finds a place by its name. What is chosen has its position too, which the owner need not see. */
export const PlaceInput: SettingEditor = ({ id, value, onChange, describedBy }) => {
  const listId = useId()
  const chosen = readPlace(value)?.name ?? ''
  const [text, setText] = useState(chosen)
  const [found, setFound] = useState<Found>(null)
  const [active, setActive] = useState<string | null>(null)
  const [dismissed, setDismissed] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const name = text.trim()
  const isChosen = chosen !== '' && name === chosen
  const allPlaces = found && 'places' in found ? found.places : []
  const places = dismissed ? [] : allPlaces
  const index = places.length > 0 ? Math.max(places.indexOf(active ?? ''), 0) : -1
  const current = index >= 0 ? places[index] : undefined
  const optionId = (at: number) => `${listId}-${at}`

  useEffect(() => {
    setFound(null)
    setActive(null)
    setDismissed(false)
    if (isChosen || name.length < 2) return
    let current = true
    const timer = setTimeout(() => {
      runCommand<{ places: string[] }>('weather_places', {
        name,
        language: currentLanguage(),
      }).then(
        (reply) => current && setFound(reply),
        (error: Error) => current && setFound({ error: error.message }),
      )
    }, PAUSE_MS)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [name, isChosen])

  // The browser says this if the form is sent with only a name typed.
  useEffect(() => {
    input.current?.setCustomValidity(isChosen ? '' : t('Choose a place from the list.'))
  }, [isChosen])

  useEffect(() => {
    if (index >= 0)
      document.getElementById(`${listId}-${index}`)?.scrollIntoView({ block: 'nearest' })
  }, [listId, index])

  function choose(place: string) {
    setText(readPlace(place)!.name)
    setActive(null)
    setDismissed(false)
    onChange(place)
    input.current?.focus()
  }

  function handleKey(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (step && places.length > 0) {
      event.preventDefault()
      setActive(places[(index + step + places.length) % places.length]!)
    } else if (event.key === 'ArrowDown' && dismissed && allPlaces.length > 0) {
      event.preventDefault()
      setDismissed(false)
      setActive(allPlaces[0]!)
    } else if (event.key === 'Escape' && places.length > 0) {
      event.preventDefault()
      event.stopPropagation()
      setDismissed(true)
      setActive(null)
    } else if (event.key === 'Enter' && !isChosen) {
      event.preventDefault()
      if (current) choose(current)
    }
  }

  const searching = !isChosen && !dismissed && name.length >= 2
  const visibleStatus = searching
    ? !found
      ? t('Searching…')
      : 'error' in found
        ? found.error
        : places.length === 0
          ? t('No place with that name was found.')
          : ''
    : ''
  const status =
    visibleStatus ||
    (searching && places.length > 0
      ? plural(places.length, '{count} place found', '{count} places found')
      : '')

  return (
    <div className="grid gap-2">
      <input
        ref={input}
        id={id}
        className="pds-input"
        type="search"
        role="combobox"
        aria-expanded={places.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-describedby={describedBy}
        aria-activedescendant={current ? optionId(index) : undefined}
        maxLength={100}
        autoComplete="off"
        placeholder={t('Search for a town')}
        value={text}
        onChange={(event) => {
          setText(event.target.value)
          setActive(null)
          setDismissed(false)
        }}
        onKeyDown={handleKey}
      />
      <ul
        id={listId}
        role="listbox"
        aria-label={t('Results')}
        className="deck-places"
        hidden={places.length === 0}
      >
        {places.map((place, at) => (
          <li
            key={place}
            id={optionId(at)}
            role="option"
            aria-selected={at === index}
            // Keeps the keyboard in the search box.
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => choose(place)}
          >
            {readPlace(place)!.name}
          </li>
        ))}
      </ul>
      <LiveStatus visible={visibleStatus !== ''} className="pds-hint">
        {status}
      </LiveStatus>
    </div>
  )
}
