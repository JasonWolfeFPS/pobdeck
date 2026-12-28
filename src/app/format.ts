import { daysBetween } from '../shared/dates.js'
import { locale, t } from './language.js'
import { datePart, dateTimeFormat } from './times.js'

export interface Actor {
  name: string
  via: 'ui' | 'mcp'
  client: string | null
}

const MEDIUM_DATE_SHORT_TIME: Intl.DateTimeFormatOptions = {
  dateStyle: 'medium',
  timeStyle: 'short',
}
const SHORT_TIME: Intl.DateTimeFormatOptions = { timeStyle: 'short' }

export const describe = (actor: Actor) =>
  actor.via === 'mcp'
    ? t('{agent}, for {name}', { agent: actor.client ?? t('An agent'), name: actor.name })
    : actor.name

export const formatTime = (iso: string) =>
  dateTimeFormat(locale(), MEDIUM_DATE_SHORT_TIME).format(new Date(iso))

export const formatClock = (iso: string) =>
  dateTimeFormat(locale(), SHORT_TIME).format(new Date(iso))

export const dayOf = (iso: string) => dateTimeFormat('sv').format(new Date(iso))

const NEAR_DAYS = 6
const format = (date: string, options: Intl.DateTimeFormatOptions) => datePart(date, options)

const capital = (text: string) => text.charAt(0).toLocaleUpperCase(locale()) + text.slice(1)

/** A date as people say it: today, tomorrow, a weekday if it is close, or the day and month. */
export function describeDate(date: string, today: string): string {
  const days = daysBetween(today, date)
  if (days === 0) return t('Today')
  if (days === 1) return t('Tomorrow')
  if (days === -1) return t('Yesterday')
  if (days > 1 && days <= NEAR_DAYS) {
    // It stands alone, and some languages do not give weekdays a capital.
    return capital(format(date, { weekday: 'long' }))
  }
  const year = date.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric'
  return format(date, { day: 'numeric', month: 'short', year })
}

/** The heading above what happened on a day. */
export function describeDay(date: string, today: string): string {
  const days = daysBetween(date, today)
  if (days === 0) return t('Today')
  if (days === 1) return t('Yesterday')
  const year = date.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric'
  return capital(format(date, { weekday: 'long', day: 'numeric', month: 'long', year }))
}

/** When something changed, in as few words as say it: a time today, then a day, then a date. */
export function describeWhen(iso: string, today: string): string {
  const date = dayOf(iso)
  const days = daysBetween(date, today)
  if (days <= 0) return formatClock(iso)
  if (days === 1) return t('Yesterday')
  if (days <= NEAR_DAYS) return capital(format(date, { weekday: 'short' }))
  const year = date.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric'
  return format(date, { day: 'numeric', month: 'short', year })
}
