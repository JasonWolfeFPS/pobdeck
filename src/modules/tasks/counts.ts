import { plural } from '../../app/language.js'

export interface TaskCounts {
  open: number
  overdue: number
  today: number
  doneToday: number
}

export function taskCountsFrom(
  modules: Record<string, Record<string, unknown>>,
): TaskCounts | null {
  const counts = (modules.tasks as { counts?: TaskCounts } | undefined)?.counts
  return counts ?? null
}

export function tasksBadgeFrom(modules: Record<string, Record<string, unknown>>) {
  const counts = taskCountsFrom(modules)
  if (!counts) return null
  const count = counts.today + counts.overdue
  return { count, label: plural(count, '{count} due', '{count} due') }
}
