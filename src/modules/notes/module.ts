import { z } from 'zod'
import { anyRecord, defineModule } from '../../worker/modules.js'
import { examples } from './examples.js'
import { cutShort, noteCommands, readNotes } from './commands.js'
import { NOTE, ORDER, readTagsAndPages } from './records.js'
import { TAG } from './tags.js'

const count = z.number().int().min(1).max(50).default(5).meta({ title: 'How many to show' })

export default defineModule({
  name: 'notes',
  title: 'Notes',
  examples,
  recordTypes: [anyRecord(NOTE), anyRecord(TAG), anyRecord(ORDER)],
  commands: noteCommands,
  widgets: [
    {
      type: 'notes',
      title: 'Notes',
      description:
        'The most recent notes, with a box to add one. Change notes with the notes tools.',
      size: { w: 6, h: 8 },
      settings: z.strictObject({ count }),
    },
    {
      type: 'note_pinned',
      title: 'Pinned note',
      description:
        'One note, shown in full and kept up to date. Use it for a page the owner looks at often. The note setting is an id from notes_list.',
      size: { w: 4, h: 6 },
      settings: z.strictObject({
        note: z.string().min(1).max(100).meta({ title: 'Note', editor: 'note' }),
      }),
    },
    {
      type: 'notes_recent',
      title: 'Recent notes',
      description: 'Links to the notes changed most recently, by title. Can show only one tag.',
      size: { w: 4, h: 4 },
      settings: z.strictObject({
        count,
        tag: z
          .string()
          .max(100)
          .default('')
          .describe(
            'Leave empty for all notes.' + ' For agents: a tag id, from notes_list with outline.',
          )
          .meta({ title: 'Tag', editor: 'note_tag' }),
      }),
    },
    {
      type: 'note_capture',
      title: 'Quick note',
      description: 'Only a box to write a note in, for catching a thought.',
      size: { w: 4, h: 3 },
      settings: z.strictObject({}),
    },
  ],
  place: {
    description:
      'A collection of notes with one tag, or inside one note, such as recipes. It has cards with their covers or a list, a search, and a filter for the tags inside its own. A new note there gets the tag, and goes inside the note.',
    settings: z.strictObject({
      tag: z
        .string()
        .max(100)
        .default('')
        .describe(
          'Its notes have this tag, or one inside it.' +
            ' For agents: a tag id, from notes_list with outline.',
        )
        .meta({ title: 'Tag', editor: 'note_tag' }),
      parent: z
        .string()
        .max(100)
        .default('')
        .describe(
          'New notes go inside this note. Without a tag, the collection is what is inside it.' +
            ' For agents: a note id, from notes_list.',
        )
        .meta({ title: 'Inside the note', editor: 'note' }),
      view: z
        .enum(['cards', 'list'])
        .default('cards')
        .meta({ title: 'Opens as', labels: { cards: 'Cards', list: 'List' } }),
      sort: z
        .enum(['title', 'changed', 'created'])
        .default('title')
        .meta({
          title: 'Order',
          labels: { title: 'Title', changed: 'Last changed', created: 'Newest' },
        }),
      add: z
        .string()
        .trim()
        .max(30)
        .default('')
        .describe('Such as New recipe. Leave empty for New note.')
        .meta({ title: 'Words on the button that adds one' }),
    }),
  },
  // The start of each is enough to choose from, and notes can be long.
  async overview({ db }) {
    const { tags, pages } = await readTagsAndPages(db)
    const { noteCount, notes } = await readNotes(db, { limit: 5 }, tags, pages)
    return {
      noteCount,
      notes: notes.map((note) => cutShort(note, 500)),
      tags: tags.pathsOf(tags.all.map(({ id }) => id)),
    }
  },
})
