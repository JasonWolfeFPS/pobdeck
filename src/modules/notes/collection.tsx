import { ArrowUpDown, LayoutGrid, Plus } from 'lucide-react'
import { useCallback, useDeferredValue, useState, type ReactNode } from 'react'
import { ErrorMessage } from '../../app/action.js'
import { ChangePlace } from '../../app/change-place.js'
import { useCommand, useDeck, type ScreenPlace } from '../../app/deck.js'
import { Empty } from '../../app/empty.js'
import { ColourLabel } from '../../app/fields.js'
import { t, type Message } from '../../app/language.js'
import { LinkContext } from '../../app/link-context.js'
import { Menu } from '../../app/menu.js'
import { PageHeader } from '../../app/page-header.js'
import { useHash } from '../../app/window.js'
import { displayOf } from '../../shared/display.js'
import { useCollectionLook } from './collection-look.js'
import { NoteDisplay } from './note-display.js'
import { FEW, MOST, NoteCard, NoteRow, SORTS } from './note-list.js'
import { NotePage } from './note-page.js'
import {
  HomeContext,
  isView,
  linkWithin,
  usePages,
  type Note,
  type Page,
  type Tag,
} from './notes.js'
import { startNote } from './session.js'

const TAG = 'tag:'

/** The notes with one tag or inside one note, as a place of its own, such as recipes. */
export function CollectionScreen({ path, place }: { path: string; place: ScreenPlace }) {
  const { data, error } = usePages()
  const [full, setFull] = useState(false)
  const home = `#/${place.id}`
  const display = `#${useHash()}` === displayOf(`${home}/${path}`)
  const goesTo = useCallback((link: string) => linkWithin(home, link), [home])
  const inside = (content: ReactNode) => (
    <HomeContext value={{ address: home, name: place.name }}>
      <LinkContext value={goesTo}>{content}</LinkContext>
    </HomeContext>
  )
  if (!isView(path) && display) return inside(<NoteDisplay key={path} id={path} />)
  if (!data) return <ErrorMessage error={error} />
  if (isView(path)) {
    return (
      <Collection
        place={place}
        home={home}
        chosen={path.startsWith(TAG) ? path.slice(TAG.length) : null}
        pages={data.pages}
        tags={data.tags}
      />
    )
  }
  return inside(
    <>
      <h1 className="sr-only">{place.name}</h1>
      <ErrorMessage error={error} />
      <div className="deck-notes" data-open data-full={full || undefined}>
        <div className="deck-note-pane">
          <NotePage
            key={path}
            id={path}
            pages={data.pages}
            tags={data.tags}
            full={{ on: full, set: setFull }}
          />
        </div>
      </div>
    </>,
  )
}

/** The tags to narrow it by: those inside its own, or any that its notes have. */
function tagsWithin(tags: Tag[], own: Tag | undefined, pages: Page[], parent: string): Tag[] {
  if (own) return tags.filter(({ path, count }) => count > 0 && path.startsWith(`${own.path}/`))
  if (!parent) return tags.filter((tag) => tag.count > 0 && tag.parent === null)
  const inside = new Set([parent])
  for (const id of inside) for (const page of pages) if (page.parent === id) inside.add(page.id)
  inside.delete(parent)
  const used = new Set(
    pages.flatMap(({ id, archived, tags }) => (inside.has(id) && !archived ? tags : [])),
  )
  return tags.filter(({ path }) => used.has(path))
}

function Collection({
  place,
  home,
  chosen,
  pages,
  tags,
}: {
  place: ScreenPlace
  home: string
  /** The id of a tag to narrow it to, which is in its address. */
  chosen: string | null
  pages: Page[]
  tags: Tag[]
}) {
  const { today } = useDeck()
  const { settings } = place
  const parent: string = settings.parent ?? ''
  const own = tags.find(({ id }) => id === settings.tag)
  const holder = pages.find(({ id }) => id === parent)
  // Showing every note in place of those that were asked for would be wrong.
  const isGone = settings.tag ? !own : parent !== '' && !holder

  const within = tagsWithin(tags, own, pages, own ? '' : parent)
  const narrowed = within.find(({ id }) => id === chosen)
  const [query, setQuery] = useState('')
  const searched = useDeferredValue(query.trim())
  const { mode, setMode, sort, setSort } = useCollectionLook(place)
  const [limit, setLimit] = useState(FEW)
  const tag = narrowed ?? own
  const { data, error } = useCommand<{ notes: Note[]; found: number }>('notes_list', {
    limit,
    sort,
    ...(searched && { query: searched }),
    ...(tag && { tag: tag.path }),
    // With a tag, the note is only where new ones go, and is not one of them.
    ...(holder && (own ? { without: holder.id } : { inside: holder.id })),
  })

  if (isGone) {
    return (
      <>
        <PageHeader title={place.name}>
          <ChangePlace place={place} />
        </PageHeader>
        <Empty
          title={t(
            settings.tag
              ? 'This tag is no longer on the deck.'
              : 'This note is no longer on the deck.',
          )}
        >
          {t('Choose what this place shows, or remove it from the side bar.')}
        </Empty>
      </>
    )
  }

  function add() {
    const id = startNote({
      ...(tag && { tags: [tag.path] }),
      // One that is in the trash or the archive cannot hold it.
      ...(holder && !holder.archived && { parent: holder.id }),
    })
    window.location.hash = `${home}/${id}`
  }
  const look = (note: Note) => ({
    note,
    tags,
    today,
    current: false,
    href: `${home}/${note.id}`,
  })

  return (
    <>
      <PageHeader
        title={place.name}
        description={
          data && t('{shown} of {total}.', { shown: data.notes.length, total: data.found })
        }
      >
        <button type="button" className="pds-button pds-button-primary deck-add" onClick={add}>
          <Plus aria-hidden="true" />
          <span>{settings.add || t('New note')}</span>
        </button>
        <ChangePlace place={place} />
      </PageHeader>
      <div className="deck-collection">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            className="pds-input flex-1"
            aria-label={t('Search {title}', { title: place.name })}
            placeholder={t('Search')}
            maxLength={200}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <Menu
            label={t('Sort by')}
            className="pds-button pds-icon-button"
            items={Object.entries<Message>(SORTS).map(([value, label]) => ({
              label: t(label),
              checked: value === sort,
              run: () => setSort(value as keyof typeof SORTS),
            }))}
          >
            <ArrowUpDown aria-hidden="true" />
          </Menu>
          <button
            type="button"
            className="pds-button pds-icon-button deck-toggle"
            aria-label={t('Show as cards')}
            title={t(mode === 'cards' ? 'Show as a list' : 'Show as cards')}
            aria-pressed={mode === 'cards'}
            onClick={() => setMode(mode === 'cards' ? 'list' : 'cards')}
          >
            <LayoutGrid aria-hidden="true" />
          </button>
        </div>
        {within.length > 0 && (
          <nav aria-label={t('Tags')}>
            <ul className="pds-filter-group">
              <li>
                <a
                  href={home}
                  className="pds-button pds-button-sm pds-filter"
                  aria-current={narrowed ? undefined : 'page'}
                >
                  {t('All')}
                </a>
              </li>
              {within.map(({ id, path, colour }) => (
                <li key={id}>
                  <a
                    href={`${home}/${TAG}${id}`}
                    className="pds-button pds-button-sm pds-filter"
                    aria-current={id === narrowed?.id ? 'page' : undefined}
                  >
                    <ColourLabel colour={colour}>
                      {own ? path.slice(own.path.length + 1) : path}
                    </ColourLabel>
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        )}
        <ErrorMessage error={error} />
        {data?.found === 0 && <p>{t(searched ? 'Nothing found.' : 'No notes here.')}</p>}
        <ul className={mode === 'cards' ? 'deck-note-cards' : 'deck-note-rows'}>
          {data?.notes.map((note) => (
            <li key={note.id}>
              {mode === 'cards' ? <NoteCard {...look(note)} covers /> : <NoteRow {...look(note)} />}
            </li>
          ))}
        </ul>
        {data && data.found > data.notes.length && (
          <div className="flex flex-wrap items-center gap-3">
            {limit < MOST ? (
              <button
                type="button"
                className="pds-button pds-button-outline"
                onClick={() => setLimit(MOST)}
              >
                {t('Show more')}
              </button>
            ) : (
              <p className="pds-hint">{t('Search to find the rest.')}</p>
            )}
          </div>
        )}
      </div>
    </>
  )
}
