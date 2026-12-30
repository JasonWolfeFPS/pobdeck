import {
  addDays,
  daysBetween,
  startOfWeek,
  toDate,
  toNumber,
  WEEKDAYS,
  weekdayIndex,
  weekdayOf,
  type Weekday,
} from '../../shared/dates.js'

export interface Schedule {
  every: 'day' | 'week'
  /** Only for daily habits. Empty means every day. */
  weekdays: Weekday[]
  /** How many times each day or week. */
  target: number
  /** Since `since`, it is checked now and then instead of each day or week. */
  established?: { since: string } | null
}
/** How many times a habit was done, by date. */
export type Counts = ReadonlyMap<string, number>

export const isScheduled = ({ every, weekdays }: Schedule, date: string) =>
  every === 'week' || weekdays.length === 0 || weekdays.includes(weekdayOf(date))

/** How many times it was done in the day or week that a date is in. */
export function countIn(schedule: Schedule, counts: Counts, date: string): number {
  if (schedule.every === 'day') return counts.get(date) ?? 0
  const monday = startOfWeek(date)
  return Array.from({ length: 7 }, (_, day) => counts.get(addDays(monday, day)) ?? 0).reduce(
    (total, count) => total + count,
    0,
  )
}

/**
 * Counts the days or weeks in a row that met the target. The current one only counts once it is
 * done, and does not break a streak before it is over. Days that are not scheduled are passed over.
 *
 * From the day a habit is established, days with nothing recorded are passed over too.
 *
 * `counts` starts at `from`, a Monday. `reachesStart` means the current streak may be longer.
 * `first` and `last` are the days or weeks at each end of the current streak. With `onlyCurrent`, it
 * stops when it has that one.
 */
export function streaks(
  schedule: Schedule,
  counts: Counts,
  today: string,
  from: string,
  { onlyCurrent = false } = {},
) {
  // In numbers, because working out dates from strings is slow for years of them.
  const weekly = schedule.every === 'week'
  const step = weekly ? 7 : 1
  const periodStart = (day: number) => (weekly ? day - weekdayIndex(day) : day)
  const done = new Map<number, number>()
  for (const [date, count] of counts) {
    const period = periodStart(toNumber(date))
    done.set(period, (done.get(period) ?? 0) + count)
  }
  const due = WEEKDAYS.map(
    (day) => weekly || schedule.weekdays.length === 0 || schedule.weekdays.includes(day),
  )
  const now = periodStart(toNumber(today))
  const oldest = toNumber(from)
  const since = schedule.established ? periodStart(toNumber(schedule.established.since)) : null
  let current: number | null = null
  let best = 0
  let run = 0
  let first: number | null = null
  let last: number | null = null
  for (let period = now; period >= oldest; period -= step) {
    if (!due[weekdayIndex(period)]) continue
    if ((done.get(period) ?? 0) >= schedule.target) {
      run++
      best = Math.max(best, run)
      if (current === null) {
        first = period
        last ??= period
      }
    } else if (period !== now && (since === null || period < since)) {
      current ??= run
      if (onlyCurrent) break
      run = 0
    }
  }
  const reachesStart = current === null && (run > 0 || (since !== null && since <= oldest))
  return {
    current: current ?? run,
    best,
    first: first === null ? null : toDate(first),
    last: last === null ? null : toDate(last),
    reachesStart,
  }
}

/**
 * How many calendar days the current streak has lasted, up to the last day or week that was done.
 * Days before `notBefore` do not count.
 */
export function daysKept(
  schedule: Schedule,
  counts: Counts,
  today: string,
  from: string,
  notBefore: string | null,
): number {
  const { first, last } = streaks({ ...schedule, established: null }, counts, today, from)
  if (first === null || last === null) return 0
  const start = notBefore !== null && notBefore > first ? notBefore : first
  const end = schedule.every === 'week' ? addDays(last, 6) : last
  return Math.max(0, daysBetween(start, end < today ? end : today) + 1)
}
