import type { Ref } from 'react'
import { t } from './language.js'

export function DetailsButton({
  ref,
  expanded,
  change,
  onClick,
}: {
  ref?: Ref<HTMLButtonElement>
  expanded: boolean
  change: string
  onClick?: () => void
}) {
  return (
    <button
      ref={ref}
      type="button"
      className="pds-button pds-button-sm"
      aria-expanded={expanded}
      aria-label={t(expanded ? 'Hide details: {change}' : 'Details: {change}', { change })}
      onClick={onClick}
    >
      {t(expanded ? 'Hide details' : 'Details')}
    </button>
  )
}
