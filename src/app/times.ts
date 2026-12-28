import { locale, t } from './language.js'

const MAX_FORMATS = 64
const formats = new Map<string, Intl.DateTimeFormat>()

const SHORT_TIME: Intl.DateTimeFormatOptions = { timeStyle: 'short' }

/**
 * Making a formatter is slow, so each is kept. One for local times is only good for the time zone
 * it was made in, and a device can move to another while the page is open.
 */
export function dateTimeFormat(
  tag: string,
  options?: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  let key = options?.timeZone ? tag : `${tag}\0${new Date().getTimezoneOffset()}`
  if (options) {
    const names = Object.keys(options) as (keyof Intl.DateTimeFormatOptions)[]
    names.sort()
    for (const name of names) {
      const value = options[name]
      if (value !== undefined) key += `\0${name}=${String(value)}`
    }
  }
  let found = formats.get(key)
  if (!found) {
    if (formats.size >= MAX_FORMATS) formats.clear()
    found = new Intl.DateTimeFormat(tag, options)
    formats.set(key, found)
  }
  return found
}

/** Part of a date, such as its weekday, in the words of the page's language. */
export const datePart = (date: string, options: Intl.DateTimeFormatOptions) =>
  dateTimeFormat(locale(), { ...options, timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`))

export const describeTime = (time: string) =>
  dateTimeFormat(locale(), SHORT_TIME).format(new Date(`1970-01-01T${time}`))

export const describeTimes = (time: string, endTime = '') =>
  time === ''
    ? t('All day')
    : endTime === '' || endTime === time
      ? describeTime(time)
      : t('{start} to {end}', { start: describeTime(time), end: describeTime(endTime) })
