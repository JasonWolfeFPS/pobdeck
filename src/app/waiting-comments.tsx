import { MessageSquare } from 'lucide-react'
import { useDeck } from './deck.js'
import { plural } from './language.js'

/** How many comments on an item wait for an agent, for a list of items. Nothing if there are none. */
export function WaitingComments({ type, id }: { type: string; id: string }) {
  const { waitingComments } = useDeck()
  const count = waitingComments.filter(
    (comment) => comment.type === type && comment.item === id,
  ).length
  if (count === 0) return null
  const label = plural(count, '{count} comment waiting', '{count} comments waiting')
  return (
    <span className="deck-comment-count" title={label}>
      <MessageSquare aria-hidden="true" />
      <span aria-hidden="true">{count}</span>
      <span className="sr-only">{label}</span>
    </span>
  )
}
