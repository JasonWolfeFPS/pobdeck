import type { SettingEditor } from '../../app/deck.js'
import { t } from '../../app/language.js'
import { FileInput } from './file-input.js'
import { LIMITS, readCharacter, toFile } from './muse-room/scene/character.js'

const nameOf = (value: string): string => {
  try {
    return value === '' ? 'Jolly' : String(JSON.parse(value).name)
  } catch {
    return '?'
  }
}

/** Chooses a character file. */
export const CharacterInput: SettingEditor = (props) => (
  <FileInput
    {...props}
    now={nameOf(props.value)}
    limit={LIMITS.bytes}
    read={async (file) => {
      const { character, problems } = readCharacter(file)
      return character && !problems.length
        ? { value: JSON.stringify(toFile(character)) }
        : { problems }
    }}
    notOne={t(
      'That is not a character file. Your agent can make one from a picture, but not this form.',
    )}
    usual={t('Go back to Jolly')}
  />
)
