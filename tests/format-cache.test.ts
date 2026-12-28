import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  dayOf,
  describeDate,
  describeDay,
  describeWhen,
  formatClock,
  formatTime,
} from '../src/app/format.js'
import { plural, setWords, translate } from '../src/app/language.js'
import de from '../src/app/languages/de.js'
import es from '../src/app/languages/es.js'
import fr from '../src/app/languages/fr.js'
import { datePart, describeTime } from '../src/app/times.js'
import { pickForm, type Language, type PluralForms } from '../src/shared/language.js'

const LOCALES: {
  language: Language
  locale: string
  words: Record<string, string | PluralForms>
}[] = [
  { language: 'en', locale: 'en-GB', words: {} },
  { language: 'de', locale: 'de-DE', words: de },
  { language: 'es', locale: 'es-ES', words: es },
  { language: 'fr', locale: 'fr-FR', words: fr },
]

const capital = (text: string, tag: string) => text.charAt(0).toLocaleUpperCase(tag) + text.slice(1)

afterEach(() => {
  setWords('en', 'en-GB', {})
  vi.restoreAllMocks()
})

describe('cached Intl formatters output parity', () => {
  it('matches uncached output across en-GB, de-DE, es-ES, and fr-FR', () => {
    const today = '2026-06-15'
    const isoToday = '2026-06-15T14:35:00Z'
    const isoYesterday = '2026-06-14T09:15:00Z'
    const isoNear = '2026-06-12T10:00:00Z'
    const isoSameYear = '2026-03-04T10:00:00Z'
    const isoOtherYear = '2025-11-20T10:00:00Z'

    for (const { language, locale, words } of LOCALES) {
      setWords(language, locale, words)

      // datePart (UTC)
      expect(datePart('2026-06-15', { weekday: 'narrow' }), locale).toBe(
        new Date('2026-06-15T00:00:00Z').toLocaleDateString(locale, {
          weekday: 'narrow',
          timeZone: 'UTC',
        }),
      )
      expect(
        datePart('2026-06-15', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          year: undefined,
        }),
        locale,
      ).toBe(
        new Date('2026-06-15T00:00:00Z').toLocaleDateString(locale, {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          year: undefined,
          timeZone: 'UTC',
        }),
      )
      expect(
        datePart('2025-12-31', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        }),
        locale,
      ).toBe(
        new Date('2025-12-31T00:00:00Z').toLocaleDateString(locale, {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          timeZone: 'UTC',
        }),
      )

      // describeTime (local timezone)
      expect(describeTime('09:30'), locale).toBe(
        new Date('1970-01-01T09:30').toLocaleTimeString(locale, { timeStyle: 'short' }),
      )

      // formatTime & formatClock (local timezone)
      expect(formatTime(isoToday), locale).toBe(
        new Date(isoToday).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }),
      )
      expect(formatClock(isoToday), locale).toBe(
        new Date(isoToday).toLocaleTimeString(locale, { timeStyle: 'short' }),
      )

      // dayOf ('sv' local timezone)
      for (const iso of [isoToday, isoYesterday, isoNear, isoSameYear, isoOtherYear]) {
        expect(dayOf(iso), `${locale} ${iso}`).toBe(new Date(iso).toLocaleDateString('sv'))
      }

      // describeDate
      expect(describeDate('2026-06-18', today), locale).toBe(
        capital(
          new Date('2026-06-18T00:00:00Z').toLocaleDateString(locale, {
            weekday: 'long',
            timeZone: 'UTC',
          }),
          locale,
        ),
      )
      expect(describeDate('2026-08-01', today), locale).toBe(
        new Date('2026-08-01T00:00:00Z').toLocaleDateString(locale, {
          day: 'numeric',
          month: 'short',
          timeZone: 'UTC',
        }),
      )
      expect(describeDate('2027-01-05', today), locale).toBe(
        new Date('2027-01-05T00:00:00Z').toLocaleDateString(locale, {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          timeZone: 'UTC',
        }),
      )

      // describeDay
      expect(describeDay('2026-06-10', today), locale).toBe(
        capital(
          new Date('2026-06-10T00:00:00Z').toLocaleDateString(locale, {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            timeZone: 'UTC',
          }),
          locale,
        ),
      )
      expect(describeDay('2025-11-20', today), locale).toBe(
        capital(
          new Date('2025-11-20T00:00:00Z').toLocaleDateString(locale, {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            timeZone: 'UTC',
          }),
          locale,
        ),
      )

      // describeWhen
      expect(describeWhen(isoToday, dayOf(isoToday)), locale).toBe(
        new Date(isoToday).toLocaleTimeString(locale, { timeStyle: 'short' }),
      )
      const nearDay = dayOf(isoNear)
      expect(describeWhen(isoNear, today), locale).toBe(
        capital(
          new Date(`${nearDay}T00:00:00Z`).toLocaleDateString(locale, {
            weekday: 'short',
            timeZone: 'UTC',
          }),
          locale,
        ),
      )
      const otherYearDay = dayOf(isoOtherYear)
      expect(describeWhen(isoOtherYear, today), locale).toBe(
        new Date(`${otherYearDay}T00:00:00Z`).toLocaleDateString(locale, {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          timeZone: 'UTC',
        }),
      )

      // pickForm
      const forms: PluralForms = { zero: 'z', one: 'o', two: 't', few: 'f', many: 'm', other: 'x' }
      for (const count of [0, 1, 2, 5, 1000]) {
        const expectedRule = new Intl.PluralRules(language).select(count)
        expect(pickForm(language, count, forms), `${language} ${count}`).toBe(
          forms[expectedRule] ?? forms.other,
        )
      }

      // fill (via translate and plural)
      expect(translate('A deck holds up to {count} notes.', { count: 12345 }), locale).toContain(
        (12345).toLocaleString(locale),
      )
      expect(plural(12345, '{count} more', '{count} more'), locale).toContain(
        (12345).toLocaleString(locale),
      )
    }
  })
})

describe('cached Intl formatters reuse, locale switching, and bounds', () => {
  it('reuses Intl.DateTimeFormat for repeated calls and equivalent canonicalized options', () => {
    setWords('en', 'en-AU', {})
    const spy = vi.spyOn(Intl, 'DateTimeFormat')

    datePart('2026-06-15', { weekday: 'short', day: 'numeric', month: 'short', year: undefined })
    datePart('2026-06-16', { month: 'short', day: 'numeric', weekday: 'short' })
    datePart('2026-06-17', { day: 'numeric', weekday: 'short', month: 'short', year: undefined })
    expect(spy).toHaveBeenCalledTimes(1)

    spy.mockClear()
    describeTime('09:30')
    describeTime('14:45')
    formatClock('2026-06-15T14:35:00Z')
    expect(spy).toHaveBeenCalledTimes(1)

    spy.mockClear()
    formatTime('2026-06-15T14:35:00Z')
    formatTime('2026-06-16T08:00:00Z')
    expect(spy).toHaveBeenCalledTimes(1)

    spy.mockClear()
    // First call may hit cache from earlier tests, so use a fresh spy after warmup or check no growth
    dayOf('2026-06-15T14:35:00Z')
    const afterFirstDayOf = spy.mock.calls.length
    dayOf('2026-06-16T08:00:00Z')
    dayOf('2026-06-17T23:00:00Z')
    expect(spy).toHaveBeenCalledTimes(afterFirstDayOf)
  })

  it('reuses Intl.PluralRules and Intl.NumberFormat across repeated calls', () => {
    const pluralSpy = vi.spyOn(Intl, 'PluralRules')
    const numberSpy = vi.spyOn(Intl, 'NumberFormat')

    const forms: PluralForms = { one: '1', other: 'n' }
    pickForm('it', 1, forms)
    pickForm('it', 2, forms)
    pickForm('it', 10, forms)
    expect(pluralSpy).toHaveBeenCalledTimes(1)

    setWords('en', 'en-NZ', {})
    translate('Count: {count}', { count: 1000 })
    translate('Count: {count}', { count: 2000 })
    plural(3000, '{count} more', '{count} more')
    expect(numberSpy).toHaveBeenCalledTimes(1)
  })

  it('switches immediately to the new locale when setWords is called', () => {
    setWords('en', 'en-GB', {})
    const enDate = datePart('2026-06-15', { weekday: 'long', month: 'long', day: 'numeric' })
    const enNum = translate('Count: {count}', { count: 12345 })

    setWords('de', 'de-DE', de)
    const deDate = datePart('2026-06-15', { weekday: 'long', month: 'long', day: 'numeric' })
    const deNum = translate('Count: {count}', { count: 12345 })

    setWords('fr', 'fr-FR', fr)
    const frDate = datePart('2026-06-15', { weekday: 'long', month: 'long', day: 'numeric' })
    const frNum = translate('Count: {count}', { count: 12345 })

    expect(enDate).toBe(
      new Date('2026-06-15T00:00:00Z').toLocaleDateString('en-GB', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        timeZone: 'UTC',
      }),
    )
    expect(deDate).toBe(
      new Date('2026-06-15T00:00:00Z').toLocaleDateString('de-DE', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        timeZone: 'UTC',
      }),
    )
    expect(frDate).toBe(
      new Date('2026-06-15T00:00:00Z').toLocaleDateString('fr-FR', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        timeZone: 'UTC',
      }),
    )
    expect(deDate).not.toBe(enDate)
    expect(frDate).not.toBe(enDate)
    expect(enNum).toContain((12345).toLocaleString('en-GB'))
    expect(deNum).toContain((12345).toLocaleString('de-DE'))
    expect(frNum).toContain((12345).toLocaleString('fr-FR'))
  })

  it('bounds the DateTimeFormat, PluralRules, and NumberFormat caches', () => {
    const dtfSpy = vi.spyOn(Intl, 'DateTimeFormat')
    const prSpy = vi.spyOn(Intl, 'PluralRules')
    const nfSpy = vi.spyOn(Intl, 'NumberFormat')

    // Prime one DateTimeFormat entry, then insert >64 distinct locale tags to trigger cache clear.
    setWords('en', 'en-GB-u-ca-gregory', {})
    datePart('2026-06-15', { day: 'numeric' })
    const afterFirstDtf = dtfSpy.mock.calls.length
    datePart('2026-06-15', { day: 'numeric' })
    expect(dtfSpy).toHaveBeenCalledTimes(afterFirstDtf)

    for (let i = 0; i < 65; i++) {
      setWords('en', `en-GB-u-hc-h23-x-k${i}`, {})
      datePart('2026-06-15', { day: 'numeric' })
    }
    const beforeRevisitDtf = dtfSpy.mock.calls.length
    setWords('en', 'en-GB-u-ca-gregory', {})
    datePart('2026-06-15', { day: 'numeric' })
    // Original entry was evicted when the bounded cache cleared, then re-cached on next call.
    expect(dtfSpy).toHaveBeenCalledTimes(beforeRevisitDtf + 1)
    datePart('2026-06-15', { day: 'numeric' })
    expect(dtfSpy).toHaveBeenCalledTimes(beforeRevisitDtf + 1)

    // Same bounding check for Intl.PluralRules cache.
    const forms: PluralForms = { one: '1', other: 'n' }
    pickForm('en-x-p0', 1, forms)
    const afterFirstPr = prSpy.mock.calls.length
    pickForm('en-x-p0', 2, forms)
    expect(prSpy).toHaveBeenCalledTimes(afterFirstPr)

    for (let i = 1; i <= 65; i++) {
      pickForm(`en-x-p${i}`, 1, forms)
    }
    const beforeRevisitPr = prSpy.mock.calls.length
    pickForm('en-x-p0', 1, forms)
    expect(prSpy).toHaveBeenCalledTimes(beforeRevisitPr + 1)
    pickForm('en-x-p0', 2, forms)
    expect(prSpy).toHaveBeenCalledTimes(beforeRevisitPr + 1)

    // Same bounding check for Intl.NumberFormat cache.
    setWords('en', 'en-GB-x-n0', {})
    translate('Count: {count}', { count: 10 })
    const afterFirstNf = nfSpy.mock.calls.length
    translate('Count: {count}', { count: 20 })
    expect(nfSpy).toHaveBeenCalledTimes(afterFirstNf)

    for (let i = 1; i <= 65; i++) {
      setWords('en', `en-GB-x-n${i}`, {})
      translate('Count: {count}', { count: 10 })
    }
    const beforeRevisitNf = nfSpy.mock.calls.length
    setWords('en', 'en-GB-x-n0', {})
    translate('Count: {count}', { count: 10 })
    expect(nfSpy).toHaveBeenCalledTimes(beforeRevisitNf + 1)
    translate('Count: {count}', { count: 20 })
    expect(nfSpy).toHaveBeenCalledTimes(beforeRevisitNf + 1)
  })
})
