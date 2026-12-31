import { CommandFailure, runCommand } from '../../app/api.js'
import { together } from '../../shared/together.js'

/** Adds a note whose id is already chosen. If an earlier try got through after all, that is fine. */
export async function addOnce(note: { id: string } & Record<string, unknown>) {
  try {
    await runCommand('notes_add', note)
  } catch (error) {
    if (!(error instanceof CommandFailure && error.code === 'conflict')) throw error
    await runCommand('notes_list', { id: note.id }).catch(() => {
      throw error
    })
  }
}

interface NewNote {
  id: string
  parent: string | null
  tags: string[]
}

/**
 * Adds notes a few at a time. One waits for the note it is inside, and for the first with each of
 * its tags, because two that make the same tag at once would clash. Those come before it.
 */
export async function addAll(
  notes: readonly NewNote[],
  onAdded: (id: string) => void,
  add: (note: NewNote & Record<string, unknown>) => Promise<unknown> = addOnce,
) {
  const adding = new Map<string, Promise<void>>()
  const makes = new Map<string, Promise<void>>()
  await together(notes, async (note) => {
    const tags = note.tags.flatMap((path) => {
      const names = path.toLowerCase().split('/')
      return names.map((_, index) => names.slice(0, index + 1).join('/'))
    })
    const first = [adding.get(note.parent ?? ''), ...tags.map((tag) => makes.get(tag))]
    const added = Promise.all(first).then(async () => {
      await add({ ...note })
      onAdded(note.id)
    })
    adding.set(note.id, added)
    for (const tag of tags) if (!makes.has(tag)) makes.set(tag, added)
    await added
  })
}
