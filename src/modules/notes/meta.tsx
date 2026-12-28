import { NotebookText } from 'lucide-react'
import { runCommand } from '../../app/api.js'
import { askToRefresh } from '../../app/changes.js'
import type { ModuleMeta } from '../../app/deck.js'
import { dailyId } from './daily.js'
import { MAX_TEXT, MAX_TITLE } from './limits.js'

const addressOf = (id: string) => `#/notes/${id}`

export default {
  widgets: ['notes', 'note_pinned', 'notes_recent', 'note_capture'],
  screen: {
    name: 'notes',
    title: 'Notes',
    icon: NotebookText,
    load: () => import('./screen.js').then((module) => ({ default: module.NotesScreen })),
    fills: true,
  },
  results: { note: { label: 'Note', address: addressOf } },
  dayPage: { label: 'Daily note', address: (date) => addressOf(dailyId(date)) },
  loadExportFiles: async () => {
    const [{ exportedNotes }, { writeVault }] = await Promise.all([
      import('./export.js'),
      import('./vault.js'),
    ])
    return (records, pictures) =>
      writeVault(
        exportedNotes(records),
        new Map([...pictures].map(([id, path]) => [id, `../${path}`])),
      ).map(({ path, text }) => ({ path: `notes/${path}`, text }))
  },
  editors: ['note', 'note_tag'],
  linkTargets: {
    label: 'Or a note',
    create: (title) => {
      const id = crypto.randomUUID()
      const done = runCommand('notes_add', { id, title: title.slice(0, MAX_TITLE) })
      return { address: addressOf(id), done: done.then(askToRefresh) }
    },
    load: async () => {
      const input = { outline: true }
      const { pages } = await runCommand<{ pages: { id: string; title: string }[] }>(
        'notes_list',
        input,
      )
      return pages.map(({ id, title }) => ({ title, address: addressOf(id) }))
    },
  },
  quickAdd: [
    {
      label: 'Add note',
      order: 2,
      maxLength: MAX_TEXT,
      add: async (text) => (await import('./session.js')).captureNote(text),
    },
  ],
} satisfies ModuleMeta
