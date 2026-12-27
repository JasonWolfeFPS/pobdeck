import { z } from 'zod'
import { defineModule } from '../../worker/modules.js'
import { directions } from './muse-room/directions.js'
import text from './muse-room/directions.md?raw'
import { LIMITS, readCharacter, toFile } from './muse-room/scene/character.js'

/** As many as an agent can use at once. */
const MAX_PROBLEMS = 20

/** Keeps a character file as short text. Agents can also send it as an object. */
const character = z
  .preprocess(
    (value) => (value !== null && typeof value === 'object' ? JSON.stringify(value) : value),
    z
      .string()
      .trim()
      .max(LIMITS.bytes, `A character file holds up to ${LIMITS.bytes} letters.`)
      .transform((value, context) => {
        if (value === '') return value
        let file: unknown
        try {
          file = JSON.parse(value)
        } catch {
          context.addIssue('That is not a character file. It has to be JSON.')
          return z.NEVER
        }
        const { character, problems } = readCharacter(file)
        for (const problem of problems.slice(0, MAX_PROBLEMS)) context.addIssue(problem)
        return character && problems.length === 0 ? JSON.stringify(toFile(character)) : z.NEVER
      }),
  )
  .default('')
  .describe('Jolly lives there until you choose a file. Your agent can make one of itself.')
  .meta({ title: 'Character', editor: 'character_file' })

const nameOf = (character: unknown): string => {
  try {
    return String(JSON.parse(String(character)).name)
  } catch {
    return 'Jolly'
  }
}

export default defineModule({
  name: 'room',
  title: 'Room',
  widgets: [
    {
      type: 'room',
      title: 'Room',
      description:
        'A small 3D room with a character who lives in it: working, sleeping and dancing.' +
        ' For agents: it can be you. The character setting takes a character file, as JSON, that says what shapes and colours it is made of. Call widget_types with type room for the directions, which you need before making one. When your look changes and you have been asked to keep it up to date, send a new file with widget_update.',
      size: { w: 6, h: 6 },
      fills: true,
      style: 'plain',
      settings: z.strictObject({
        character,
        time: z
          .enum(['clock', 'day', 'evening', 'night'])
          .default('clock')
          .meta({
            title: 'Light',
            labels: {
              clock: 'By the time of day',
              day: 'Always day',
              evening: 'Always evening',
              night: 'Always night',
            },
          }),
        doing: z
          .enum(['routine', 'work', 'sleep', 'dance'])
          .default('routine')
          .meta({
            title: 'What it does',
            labels: {
              routine: 'By the time of day',
              work: 'Work',
              sleep: 'Sleep',
              dance: 'Dance',
            },
          }),
      }),
      label: ({ character }) => `${nameOf(character)}’s room`,
      brief: ({ character, ...settings }) => ({
        ...settings,
        character: character
          ? `${nameOf(character)}. For the whole file, use record_read with type widget.`
          : 'Jolly, who comes with BotDeck.',
      }),
      guide: () =>
        directions({
          text,
          check:
            'Then send it with `widget_update` and `dryRun: true`: read `deck_overview` for the id and version of the room widget, and put the file in `settings` as `{ "character": { ... } }`. If anything is wrong, the reply says what to fix. That checks how the file is written, and not how it looks. When it passes, send it again without `dryRun`. It can be undone. To start from the character that is there now, use `record_read` with type `widget`.',
          compare:
            'You cannot see the room, so ask your owner to choose **Save picture sheet** in the menu of the room and send you the picture.',
        }),
    },
  ],
})
