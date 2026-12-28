import { PageIcon } from '../../app/page-icon.js'
import { addressOf, type Page } from './notes.js'
import { useOpenTitle } from './session.js'

export function PageLink({ page, current = false }: { page: Page; current?: boolean }) {
  // The open note is called what its page says, which the deck may not have yet.
  const title = useOpenTitle(page.id)
  return (
    <a
      href={addressOf(page.id)}
      className="deck-page-link"
      aria-current={current ? 'page' : undefined}
      draggable={false}
    >
      <PageIcon icon={page.icon || 'note'} />
      <span>{title || page.title}</span>
    </a>
  )
}
