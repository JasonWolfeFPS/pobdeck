import { useMemo } from 'react'
import type { SettingEditor } from '../../app/deck.js'
import { t } from '../../app/language.js'
import { FileInput, toChooser } from './file-input.js'
import { HOME_LIMITS, readHome } from './muse-room/scene/home.js'
import house from './muse-room/scene/homes/house.json'

const EXAMPLE = JSON.stringify(house)

function namesOf(value: string): string {
  if (value === '') return t('The usual room')
  try {
    return JSON.parse(value)
      .rooms.map(({ name }: { name: string }) => name)
      .join(', ')
  } catch {
    return '?'
  }
}

/** What an agent could still improve. */
function adviceOn(value: string): string[] {
  if (value === '') return []
  try {
    return readHome(JSON.parse(value)).notes
  } catch {
    return []
  }
}

/** Chooses a rooms file, and says what could be better about the one there is. */
export const RoomsInput: SettingEditor = (props) => {
  const advice = useMemo(() => adviceOn(props.value), [props.value])
  return (
    <div className="grid gap-2">
      <FileInput
        {...props}
        now={namesOf(props.value)}
        limit={HOME_LIMITS.bytes}
        read={async (file) => {
          const { home, problems } = readHome(file)
          return home ? { value: JSON.stringify(file) } : { problems }
        }}
        notOne={t(
          'That is not a rooms file. Your agent can make one from photos, but not this form.',
        )}
        usual={t('Go back to the usual room')}
      >
        {props.value !== EXAMPLE && (
          <button
            type="button"
            className="pds-button pds-button-sm"
            onClick={() => {
              toChooser(props.id)
              props.onChange(EXAMPLE)
            }}
          >
            {t('Try a house')}
          </button>
        )}
      </FileInput>
      {advice.length > 0 && (
        <div className="text-sm">
          <p>{t('Your agent could still improve this:')}</p>
          <ul className="list-disc pl-5">
            {advice.map((each) => (
              <li key={each}>{each}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
