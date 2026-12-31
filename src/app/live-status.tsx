import type { CSSProperties, ReactNode } from 'react'
import { plural, t } from './language.js'

/**
 * Always stays mounted in the accessibility tree so screen readers notice text changes without
 * moving focus. Uses `.sr-only` instead of `hidden` or `display: none` when not shown visually.
 */
export function LiveStatus({
  children,
  visible = false,
  className,
  style,
}: {
  children?: ReactNode
  /** Whether to show the status visually with `className`. When false, uses `.sr-only`. */
  visible?: boolean
  /** Classes applied when `visible` is true. Defaults to `pds-hint`. */
  className?: string
  /** Inline styles applied when `visible` is true. */
  style?: CSSProperties
}) {
  return (
    <p
      role="status"
      aria-atomic="true"
      className={visible ? (className ?? 'pds-hint') : 'sr-only'}
      style={visible ? style : undefined}
    >
      {children}
    </p>
  )
}

/** Says how many a search beside it has found, or nothing while there is no search. */
export function SearchStatus({ found }: { found: number | undefined }) {
  return (
    <LiveStatus>
      {found !== undefined &&
        (found === 0 ? t('Nothing found.') : plural(found, '{count} found', '{count} found'))}
    </LiveStatus>
  )
}
