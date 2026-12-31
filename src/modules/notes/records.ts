import { z } from 'zod'
import { dayOf } from './daily.js'
import { MAX_DEPTH, MAX_NOTES } from './limits.js'
import { prepareTags, tagsFromRows, type Tags } from './tags.js'
import { withoutMarks } from '../../shared/markdown.js'
import { CommandError } from '../../worker/commands/errors.js'
import {
  checkRoom,
  findRecord,
  parseRows,
  prepareListRecords,
  recordFields,
  type RecordType,
  type Row,
  type StoredRecord,
} from '../../worker/commands/store.js'

export const MAX_PAGES = MAX_NOTES

export const TEMPLATES = ['none', 'template', 'daily'] as const

// Notes from before there were pages have only text.
const noteData = z.object({
  text: z.string(),
  title: z.string().default(''),
  parent: z.string().nullable().default(null),
  icon: z.string().default(''),
  cover: z.string().nullable().default(null),
  /** Ids of tags. */
  tags: z.array(z.string()).default([]),
  favourite: z.boolean().default(false),
  archived: z.boolean().default(false),
  /** Whether new notes can start from it, or every daily note does. */
  template: z.enum(TEMPLATES).default('none'),
})
export type NoteData = z.infer<typeof noteData>

const nameOf = ({ title, text }: Pick<NoteData, 'title' | 'text'>) =>
  title || withoutMarks(text).trim().split('\n')[0] || 'Untitled'

export const NOTE_ROOM = { max: MAX_PAGES, message: `A deck holds up to ${MAX_PAGES} notes.` }

export const NOTE: RecordType<NoteData> = {
  name: 'note',
  commentable: true,
  table: 'notes',
  schema: noteData,
  nested: { levels: MAX_DEPTH, message: `Pages can be up to ${MAX_DEPTH} deep.` },
  // Only the start is needed, and taking the marks off a long note is slow.
  title: ({ title, text }) => title || withoutMarks(text.slice(0, 300)),
  notSearched: ['$.parent', '$.cover', '$.icon', '$.tags', '$.template'],
  checkRestore: (db, back, draft) =>
    checkRoom(db, NOTE, { ...NOTE_ROOM, adding: draft.adding(NOTE, back) }),
}

/** The order that notes were put in by hand, for those inside one note, by its id, or at the top. */
const orderData = z.object({ notes: z.array(z.string()) })
export const ORDER: RecordType<z.infer<typeof orderData>> = {
  name: 'note order',
  table: 'note_orders',
  schema: orderData,
  title: () => 'Order of notes',
  notSearched: ['$'],
  unlisted: true,
}
export const orderId = (parent: string | null) => parent ?? 'top'

export const noteSchema = noteData.extend({
  ...recordFields,
  tags: z.array(z.string()).describe('Such as work or work/clients.'),
  match: z.string().optional().describe('The words around what was searched for.'),
  cut: z.literal(true).optional().describe('Present if only the start of the text is here.'),
})
export type Note = z.infer<typeof noteSchema>
export const toNote = ({ data, ...record }: StoredRecord<NoteData>, tags: Tags) =>
  noteSchema.parse({ ...record, ...data, tags: tags.pathsOf(data.tags) })

/** A page as a list of pages shows it. */
export const pageSchema = z.object({
  id: z.string(),
  version: z.number().int(),
  title: z.string().describe('The title, or the first line of a note without one.'),
  icon: z.string(),
  parent: z.string().nullable(),
  tags: z.array(z.string()),
  favourite: z.boolean(),
  archived: z.boolean().describe('True if it, or a note it is inside, is in the archive.'),
  template: z.enum(TEMPLATES),
  day: z.string().nullable().describe('The date, if it is a daily note.'),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type Page = z.infer<typeof pageSchema>

interface PageRow extends Omit<Page, 'tags' | 'favourite' | 'archived' | 'day'> {
  text: string
  tags: string
  favourite: number
  archived: number
}

function pagesFromRows(results: readonly PageRow[], orderRows: readonly Row[], tags: Tags): Page[] {
  const orders = parseRows(ORDER, orderRows)
  const live = new Map(results.map((row) => [row.id, row]))
  const places = new Map(
    orders.flatMap(({ id, data }) => data.notes.map((note, index) => [`${id} ${note}`, index])),
  )
  const isArchived = (row: PageRow) => {
    let at: PageRow | undefined = row
    for (let depth = 0; at && depth <= MAX_DEPTH; depth++) {
      if (at.archived) return true
      at = at.parent === null ? undefined : live.get(at.parent)
    }
    return false
  }
  /** Two moves at the same moment can put notes inside each other. They are shown at the top. */
  const isLooped = (row: PageRow) => {
    const seen = new Set<string>()
    for (let at: PageRow | undefined = row; at;) {
      if (seen.has(at.id)) return true
      seen.add(at.id)
      at = at.parent === null ? undefined : live.get(at.parent)
    }
    return false
  }
  return results
    .map((row) => {
      const { text, ...page } = row
      // If the page it was in has gone, it is shown at the top rather than nowhere.
      const parent =
        page.parent !== null && live.has(page.parent) && !isLooped(row) ? page.parent : null
      return {
        place: places.get(`${orderId(parent)} ${page.id}`) ?? Infinity,
        page: {
          ...page,
          title: nameOf({ title: page.title, text }).slice(0, 200),
          parent,
          tags: tags.pathsOf(JSON.parse(page.tags) as string[]),
          favourite: page.favourite === 1,
          archived: isArchived(row),
          day: dayOf(page.id),
        },
      }
    })
    .sort(
      (a, b) =>
        (a.place === b.place ? 0 : a.place - b.place) ||
        a.page.title.localeCompare(b.page.title, undefined, { numeric: true }),
    )
    .map(({ page }) => page)
}

/** Every page without its text, in the owner's order, then by title. */
export async function readPages(db: D1Database, tags: Tags): Promise<Page[]> {
  const [rows, orders] = await db.batch([
    preparePageRows(db),
    prepareListRecords(db, ORDER, 'live', MAX_PAGES),
  ])
  return pagesFromRows(rows!.results as PageRow[], orders!.results as Row[], tags)
}

export async function readTagsAndPages(db: D1Database): Promise<{ tags: Tags; pages: Page[] }> {
  const [tagRows, pageRows, orderRows] = await db.batch([
    prepareTags(db),
    preparePageRows(db),
    prepareListRecords(db, ORDER, 'live', MAX_PAGES),
  ])
  const tags = tagsFromRows(tagRows!.results as Row[])
  return {
    tags,
    pages: pagesFromRows(pageRows!.results as PageRow[], orderRows!.results as Row[], tags),
  }
}

const preparePageRows = (db: D1Database) =>
  db
    .prepare(
      `SELECT id, version, created_at AS createdAt, updated_at AS updatedAt, substr(data ->> 'text', 1, 300) AS text,
         coalesce(data ->> 'title', '') AS title, coalesce(data ->> 'icon', '') AS icon,
         data ->> 'parent' AS parent, coalesce(data ->> 'tags', '[]') AS tags,
         coalesce(data ->> 'favourite', 0) AS favourite,
         coalesce(data ->> 'archived', 0) AS archived,
         coalesce(data ->> 'template', 'none') AS template
       FROM notes WHERE deleted_at IS NULL ORDER BY seq DESC LIMIT ?1`,
    )
    .bind(MAX_PAGES)

/** Refuses to put pages in one that is missing, inside itself, or too deep. */
export async function checkParent(db: D1Database, parent: string, children: string[] = []) {
  const [around, levels, { deletedAt }] = await Promise.all([
    readAround(db, parent),
    countLevels(db, children),
    findRecord(db, NOTE, parent),
  ])
  if (deletedAt !== null) {
    throw new CommandError('conflict', 'That page is in the trash. Restore it first.')
  }
  if (around.some((id) => children.includes(id))) {
    throw new CommandError('conflict', 'A page cannot go inside itself.')
  }
  // What is inside them moves too.
  if (around.length + levels > MAX_DEPTH) {
    throw new CommandError('conflict', `Pages can be up to ${MAX_DEPTH} deep.`)
  }
}

/** This page and those it is inside, from the nearest. One more than are allowed is enough. */
async function readAround(db: D1Database, id: string): Promise<string[]> {
  const { results } = await db
    .prepare(
      `WITH RECURSIVE around (id, parent, depth) AS (
         SELECT id, data ->> 'parent', 1 FROM notes WHERE id = ?1 AND deleted_at IS NULL
         UNION ALL
         SELECT notes.id, notes.data ->> 'parent', depth + 1
         FROM around CROSS JOIN notes ON notes.id = around.parent
         WHERE notes.deleted_at IS NULL AND depth <= ?2
       ) SELECT id FROM around ORDER BY depth`,
    )
    .bind(id, MAX_DEPTH)
    .all<{ id: string }>()
  return results.map((row) => row.id)
}

/** How many levels these pages and those inside them take up, up to the most there can be. */
async function countLevels(db: D1Database, ids: string[]): Promise<number> {
  if (ids.length === 0) return 1
  const levels = await db
    .prepare(
      `WITH RECURSIVE inside (id, level) AS (
         SELECT value, 1 FROM json_each(?1)
         UNION
         SELECT notes.id, level + 1 FROM inside CROSS JOIN notes
         ON notes.data ->> 'parent' = inside.id AND notes.deleted_at IS NULL
         WHERE level < ?2
       ) SELECT MAX(level) AS levels FROM inside`,
    )
    .bind(JSON.stringify(ids), MAX_DEPTH)
    .first<number>('levels')
  return levels ?? 1
}

/** These pages and every live one inside them, at any depth. */
export async function withInside(db: D1Database, ids: string[]): Promise<string[]> {
  // Each is found once, so this ends even if two moves at the same moment made a loop.
  const { results } = await db
    .prepare(
      `WITH RECURSIVE inside (id) AS (
         SELECT value FROM json_each(?1)
         UNION
         SELECT notes.id FROM inside CROSS JOIN notes
         ON notes.data ->> 'parent' = inside.id AND notes.deleted_at IS NULL
       ) SELECT id FROM inside`,
    )
    .bind(JSON.stringify(ids))
    .all<{ id: string }>()
  return results.map(({ id }) => id)
}
