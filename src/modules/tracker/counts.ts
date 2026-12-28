import { plural } from '../../app/language.js'
import type { OPEN_STATUSES } from '../../shared/tracker.js'

export type TrackerCounts = Record<(typeof OPEN_STATUSES)[number], number>

export function trackerBadgeFrom(modules: Record<string, Record<string, unknown>>) {
  const counts = (modules.tracker as { counts?: TrackerCounts } | undefined)?.counts
  if (!counts) return null
  const count = counts.needs_you
  return { count, label: plural(count, '{count} needs you', '{count} need you') }
}
