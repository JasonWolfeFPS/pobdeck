import { useEffect, useRef, useState } from 'react'
import { runCommand } from '../../app/api.js'
import type { SettingEditor } from '../../app/deck.js'
import { currentLanguage, plural, t } from '../../app/language.js'
import { LiveStatus } from '../../app/live-status.js'
import { readPlace } from './places.js'

const PAUSE_MS = 350
type Found = { places: string[] } | { error: string } | null

/** Finds a place by its name. What is chosen has its position too, which the owner need not see. */
export const PlaceInput: SettingEditor = ({ id, value, onChange }) => {
  const chosen = readPlace(value)?.name ?? ''
  const [text, setText] = useState(chosen)
  const [found, setFound] = useState<Found>(null)
  const input = useRef<HTMLInputElement>(null)
  const name = text.trim()
  const isChosen = chosen !== '' && name === chosen
  const places = found && 'places' in found ? found.places : []

  useEffect(() => {
    setFound(null)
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

  function choose(place: string) {
    setText(readPlace(place)!.name)
    onChange(place)
    input.current?.focus()
  }

  const searching = !isChosen && name.length >= 2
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
        maxLength={100}
        autoComplete="off"
        placeholder={t('Search for a town')}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || isChosen || event.nativeEvent.isComposing) return
          event.preventDefault()
          if (places[0]) choose(places[0])
        }}
      />
      {places.length > 0 && (
        <ul className="deck-places">
          {places.map((place) => (
            <li key={place}>
              <button type="button" onClick={() => choose(place)}>
                {readPlace(place)!.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      <LiveStatus visible={visibleStatus !== ''} className="pds-hint">
        {status}
      </LiveStatus>
    </div>
  )
}
