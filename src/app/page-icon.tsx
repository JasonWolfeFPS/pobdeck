import { isIconName } from '../shared/page-icons.js'
import { Icon } from './icons.js'

/** A built-in icon or an emoji. Decoration only: the words beside it say what it means. */
export function PageIcon({ icon }: { icon: string }) {
  if (!icon) return null
  if (isIconName(icon)) return <Icon name={icon} />
  return (
    <span className="deck-emoji" aria-hidden="true">
      {icon}
    </span>
  )
}
