import { useContext, useLayoutEffect, useRef } from 'react'
import { ErrorMessage } from '../../app/action.js'
import { useCommand } from '../../app/deck.js'
import { CloseDisplay, useDisplay } from '../../app/display.js'
import { t } from '../../app/language.js'
import { Markdown } from '../../app/markdown.js'
import { PageIcon } from '../../app/page-icon.js'
import { withoutMarks } from '../../shared/markdown.js'
import { HomeContext, useNoteAddress, type Note } from './notes.js'
import type { NoteSession } from './saving.js'
import { useSession, useSessionState } from './session.js'

/** The size of the text, where 1 is as in a widget. The smallest is as small as a caption. */
const LARGEST = 3
const SMALLEST = 0.86
/** For a note too long for one screen, which has to be scrolled anyway. */
const SCROLLING = 1.25
/** How many times to halve the gap between a size that fits and one that does not. */
const TRIES = 6
/** The least time from one fitting to the next. */
const BETWEEN_MS = 100
/** The narrowest a column may be, before its text is made larger or smaller. */
const COLUMN_PX = 272

/** A note alone on the screen, in the largest text that fits without scrolling. */
export function NoteDisplay({ id }: { id: string }) {
  const { data, error, code } = useCommand<{ notes: Note[] }>('notes_list', { id })
  const session = useSession(id, data?.notes[0])
  const address = useNoteAddress()(id)
  useDisplay(address)

  const close = <CloseDisplay address={address} />
  if (session) return <Shown session={session}>{close}</Shown>
  return (
    <div className="deck-display">
      <header>
        <h1 className="sr-only">{t('Display mode')}</h1>
        {code === 'not_found' ? (
          <p>{t('This note is not on the deck. It may be in the trash, under History.')}</p>
        ) : (
          <ErrorMessage error={error} />
        )}
        {close}
      </header>
    </div>
  )
}

function Shown({ session, children }: { session: NoteSession; children: React.ReactNode }) {
  const { title, icon, text } = useSessionState(session).mine
  const page = useRef<HTMLDivElement>(null)
  const { name } = useContext(HomeContext)

  useLayoutEffect(() => {
    const frame = page.current!
    let [width, height] = [frame.clientWidth, frame.clientHeight]
    let fitted = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    const now = () => {
      clearTimeout(timer)
      timer = undefined
      fit(frame, frame.firstElementChild as HTMLElement)
      fitted = performance.now()
    }
    // Each try lays out the whole note, so while a window is being resized it only keeps up.
    const refit = () => {
      timer ??= setTimeout(now, Math.max(0, fitted + BETWEEN_MS - performance.now()))
    }
    now()
    // It calls this once at the start too, when nothing has changed.
    const observer = new ResizeObserver(() => {
      if (frame.clientWidth === width && frame.clientHeight === height) return
      ;[width, height] = [frame.clientWidth, frame.clientHeight]
      refit()
    })
    observer.observe(frame)
    // Neither of these events reaches the page from what it happens to.
    frame.addEventListener('load', refit, true)
    frame.addEventListener('toggle', refit, true)
    document.fonts.addEventListener('loadingdone', refit)
    return () => {
      clearTimeout(timer)
      observer.disconnect()
      frame.removeEventListener('load', refit, true)
      frame.removeEventListener('toggle', refit, true)
      document.fonts.removeEventListener('loadingdone', refit)
    }
  }, [text])

  return (
    <article className="deck-display">
      <header>
        <h1 className="sr-only">{name ?? t('Notes')}</h1>
        {/* The text's own headings start at the third level. */}
        <h2 className={title ? undefined : 'sr-only'}>
          <PageIcon icon={icon} />
          {title || withoutMarks(text.slice(0, 300)).split('\n')[0] || t('Untitled')}
        </h2>
        {children}
      </header>
      <div ref={page} className="deck-display-page">
        <Markdown text={text} />
      </div>
    </article>
  )
}

/** Finds the largest text, and then the fewest columns, that show everything at once. */
function fit(page: HTMLElement, content: HTMLElement) {
  const { clientWidth: width, clientHeight: height } = page
  if (width === 0 || height === 0) return

  const draw = (scale: number, columns: number, scrolls = false) => {
    content.style.zoom = `${scale}`
    content.style.columnCount = `${columns}`
    content.style.height = scrolls ? 'auto' : `${height / scale}px`
    content.style.setProperty('--deck-display-columns', `${columns}`)
    content.style.setProperty('--deck-display-height', `${height / scale}px`)
  }
  const choices = (scale: number, fewest = 1) => {
    const most = Math.max(1, Math.floor(width / scale / COLUMN_PX))
    return Array.from({ length: Math.max(0, most - fewest + 1) }, (_, index) => fewest + index)
  }
  const isWide = (element: Element) => element.scrollWidth > element.clientWidth + 1
  const tablesFit = () => ![...content.querySelectorAll('.deck-prose-table')].some(isWide)
  /** What does not fit goes into more columns at the side, or below if it cannot be divided. */
  const columnsFor = (scale: number, fewest: number) =>
    choices(scale, fewest).find((columns) => {
      draw(scale, columns)
      return !isWide(content) && content.scrollHeight <= content.clientHeight + 1 && tablesFit()
    })

  let best: [scale: number, columns: number] | null = null
  // Larger text never fits in fewer columns than smaller text needs.
  const attempt = (scale: number) => {
    const columns = columnsFor(scale, best?.[1] ?? 1)
    if (columns) best = [scale, columns]
    return columns !== undefined
  }
  if (!attempt(LARGEST) && attempt(SMALLEST)) {
    let [fits, tooLarge] = [SMALLEST, LARGEST]
    for (let index = 0; index < TRIES; index++) {
      const middle = (fits + tooLarge) / 2
      if (attempt(middle)) fits = middle
      else tooLarge = middle
    }
  }
  page.toggleAttribute('data-scrolls', best === null)
  if (best) return draw(...(best as [number, number]))
  // Too long for one screen, so it is a comfortable size, in columns to need the least scrolling.
  const columns = choices(SCROLLING).findLast((count) => {
    draw(SCROLLING, count, true)
    return tablesFit()
  })
  draw(SCROLLING, columns ?? 1, true)
}
