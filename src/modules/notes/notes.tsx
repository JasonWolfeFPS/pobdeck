import { createContext, useContext } from 'react'
import type { Actor } from '../../app/api.js'
import { useAhead, useCommand, useDeck } from '../../app/deck.js'
import type { LabelColour } from '../../shared/colours.js'

export type Template = 'none' | 'template' | 'daily'
export interface NoteFields {
  text: string
  title: string
  parent: string | null
  icon: string
  cover: string | null
}
export interface Note extends NoteFields {
  id: string
  version: number
  updatedAt: string
  updatedBy: Actor
  tags: string[]
  favourite: boolean
  archived: boolean
  template: Template
  /** The words around what was searched for. */
  match?: string
}
/** A note without its text. */
export interface Page {
  id: string
  version: number
  title: string
  icon: string
  parent: string | null
  tags: string[]
  favourite: boolean
  /** Also true if a note it is inside is in the archive. */
  archived: boolean
  template: Template
  /** Its date, if it is a daily note. */
  day: string | null
  createdAt: string
  updatedAt: string
}
export interface Tag {
  id: string
  /** With the tags it is inside, such as work/clients. */
  path: string
  name: string
  colour: LabelColour
  parent: string | null
  count: number
}

export const usePages = () =>
  useCommand<{ pages: Page[]; tags: Tag[] }>('notes_list', { outline: true })
const NOTES = '#/notes'

/** What the parts around an open note ask for. */
export const linksTo = (id: string) => ({ query: addressOf(id), limit: 20 })
/** Asks for those parts while the note is still loading. Null if there is no note to wait for. */
export function useAroundNote(id: string | null, links: boolean) {
  const { settings } = useDeck()
  useAhead(
    id === null
      ? []
      : [
          ...(settings?.comments
            ? ([
                ['comments_read', { type: 'note', id }],
                ['agent_email_read', {}],
              ] as [string, object][])
            : []),
          ...(links ? ([['search', linksTo(id)]] as [string, object][]) : []),
        ],
  )
}
/** The address of a note that works everywhere, for links in text and from other pages. */
export const addressOf = (id: string) => `${NOTES}/${id}`
/** Where a note was opened from: all of the notes, or a place that has some of them. */
export const HomeContext = createContext<{ address: string; name: string | null }>({
  address: NOTES,
  name: null,
})
/** Gives the address that opens a note without leaving the place that this is in. */
export function useNoteAddress() {
  const { address } = useContext(HomeContext)
  return (id: string) => `${address}/${id}`
}

const TO_A_NOTE = /^#\/notes\/([\w-]+)(?:\/display)?$/
/** Where a link goes from a place: to the same note there, and to anything else as it is. */
export function linkWithin(home: string, link: string): string {
  const id = TO_A_NOTE.exec(link)?.[1]
  return id === undefined || isView(id) ? link : home + link.slice(NOTES.length)
}

/** A list of notes in place of one note: all of them, some, or those with a tag. */
export const viewOf = (view: 'favourites' | 'daily' | 'templates' | 'archive' | `tag:${string}`) =>
  `#/notes/${view}`
export const isView = (path: string) =>
  ['', 'favourites', 'daily', 'templates', 'archive'].includes(path) || path.startsWith('tag:')

export interface TreePage extends Page {
  depth: number
}

/** The pages with each one's own pages after it. */
export function inTree(pages: Page[]): TreePage[] {
  const inside = Map.groupBy(pages, ({ parent }) => parent)
  const list = (parent: string | null, depth: number): TreePage[] =>
    (inside.get(parent) ?? []).flatMap((page) => [{ ...page, depth }, ...list(page.id, depth + 1)])
  return list(null, 0)
}

/** The pages around one, from the top. */
export function pagesAround(pages: Page[], id: string): Page[] {
  const around: Page[] = []
  let at = pages.find((page) => page.id === id)
  while (at?.parent && around.length < pages.length) {
    const { parent } = at
    at = pages.find((page) => page.id === parent)
    if (at) around.unshift(at)
  }
  return around
}
