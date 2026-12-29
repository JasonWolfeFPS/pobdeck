import { z } from 'zod'
import { isTimeZone } from '../../shared/dates.js'
import { LANGUAGE_CODES, LANGUAGES } from '../../shared/language.js'
import { ICON_BY_NAME } from '../../shared/page-icons.js'
import {
  arrangePagePlaces,
  arrangePages,
  orderPlaces,
  PAGES,
  PLACE_ID,
  reorderWithin,
  SWITCHES,
  SYSTEM_PLACES,
} from '../../shared/pages.js'
import { placeTypeOf } from '../registry.js'
import { dashboardType, readDashboards } from './dashboards.js'
import { defineWrite } from './define.js'
import { CommandError } from './errors.js'
import { iconName } from './icons.js'
import { orNull } from './nullable.js'
import {
  moduleNames,
  pageChoices,
  settingsData,
  settingsSchema,
  SETTINGS_ID,
  settingsType,
  toSettings,
  type SettingsData,
} from './settings.js'
import { findRecord, findRecords } from './store.js'
import { resolveTheme } from './themes.js'

const MAX_DECK_NAME = 40
/** Dashboards in the trash keep their place, up to this many. */
const MAX_ORDER = 100
/** How many places can be added to the pages every deck has. */
const MAX_PLACES = 30
/** Room for every dashboard, those in the trash, and every place. */
const MAX_PLACE_ORDER = 200

type SavedPlace = SettingsData['places'][number]

const placeChange = z.object({
  id: z
    .string()
    .min(1)
    .max(100)
    .optional()
    .describe('A place from the settings. Leave out to add one.'),
  page: z.enum(PAGES).optional().describe('Needed to add one. It cannot be changed later.'),
  name: orNull(z.string().trim().min(1).max(50))
    .optional()
    .describe('Needed to add one. For a usual page, null goes back to its own name.'),
  icon: orNull(iconName).optional().describe(`${ICON_BY_NAME} Null for that of the page.`),
  shown: z
    .boolean()
    .optional()
    .describe('False leaves it out of the side bar. It still opens from search.'),
  settings: z
    .record(z.string(), z.unknown())
    .optional()
    .describe(
      'What it shows, as widget_types describes under places. Send only those to change. Only for a place that was added.',
    ),
  remove: z
    .literal(true)
    .optional()
    .describe(
      'Removes a place that was added. What it shows is kept. Leave out a usual page with shown.',
    ),
})
type PlaceChange = z.infer<typeof placeChange>

const isUsual = (id: string) => (PAGES as readonly string[]).includes(id)

function checkPlaceSettings(page: string, value: Record<string, unknown>) {
  const type = placeTypeOf(page)
  if (!type) {
    throw new CommandError(
      'invalid_input',
      `The ${page} page can only be in the side bar once. See places in widget_types.`,
    )
  }
  const result = type.settings.safeParse(value)
  if (result.success) return result.data
  const problems = result.error.issues.map(({ path, message }) => [...path, message].join(': '))
  throw new CommandError('invalid_input', 'The {type} settings are not valid. {problems}', {
    type: page,
    problems: problems.join(' '),
  })
}

/** Applies changes to places in turn. Whether a usual page is shown is kept with the pages. */
function changePlaces(before: SettingsData, changes: readonly PlaceChange[]) {
  let { pages, places } = before
  for (const { id, page, name, icon, shown, settings, remove } of changes) {
    if (id === undefined) {
      if (!page || !name) {
        throw new CommandError('invalid_input', 'Give the new place a page and a name.')
      }
      places = [
        ...places,
        {
          id: `${PLACE_ID}${crypto.randomUUID()}`,
          page,
          name,
          ...(icon && { icon }),
          shown: shown ?? true,
          settings: checkPlaceSettings(page, settings ?? {}),
        },
      ]
      if (places.filter((place) => !isUsual(place.id)).length > MAX_PLACES) {
        throw new CommandError('conflict', `A deck holds up to ${MAX_PLACES} added places.`)
      }
      continue
    }
    const usual = isUsual(id)
    const old: SavedPlace | undefined =
      places.find((place) => place.id === id) ??
      (usual ? { id, page: id, shown: true, settings: {} } : undefined)
    if (!old) {
      throw new CommandError('not_found', 'There is no place with this id. See deck_overview.')
    }
    if (page !== undefined && page !== old.page) {
      throw new CommandError('invalid_input', 'The page of a place cannot change. Add another.')
    }
    if (usual && (settings || remove)) {
      throw new CommandError(
        'invalid_input',
        'This is the usual page, which shows everything. Leave it out with shown, or add a place that has settings.',
      )
    }
    if (remove) {
      places = places.filter((place) => place.id !== id)
      continue
    }
    if (!usual && name === null) {
      throw new CommandError('invalid_input', 'A place that was added needs a name.')
    }
    if (usual && shown !== undefined) {
      pages = arrangePages(pages).map((choice) =>
        choice.page === id ? { ...choice, shown } : choice,
      )
    }
    const nextName = name === undefined ? old.name : name
    const nextIcon = icon === undefined ? old.icon : icon
    const next: SavedPlace = {
      id,
      page: old.page,
      ...(nextName && { name: nextName }),
      ...(nextIcon && { icon: nextIcon }),
      shown: usual ? true : (shown ?? old.shown),
      settings: settings
        ? checkPlaceSettings(old.page, { ...old.settings, ...settings })
        : old.settings,
    }
    places = places.some((place) => place.id === id)
      ? places.map((place) => (place.id === id ? next : place))
      : [...places, next]
  }
  return { pages, places }
}

/** Checks the ids of dashboards that something is to be done with. */
async function checkDashboards(db: D1Database, ids: readonly string[]) {
  const chosen = await findRecords(db, dashboardType, [...new Set(ids)])
  if (chosen.some(({ deletedAt }) => deletedAt !== null)) {
    throw new CommandError('conflict', 'This dashboard is in the trash. Restore it first.')
  }
}

const unique = (ids: readonly string[]) => [...new Set(ids)]

export const settingsUpdate = defineWrite({
  name: 'settings_update',
  title: 'Change deck settings',
  description:
    'Change the deck’s settings, and what is in its side bar. Read them with deck_overview first and pass their version. Send only what should change. Appearance applies to every device the deck is open on; system follows each device’s own light or dark setting. The side bar is one list of places: dashboards, pages of modules, history and settings. Add a place for part of a page, such as the notes with one tag or the tasks of one category, with places, and order them all with placeOrder.',
  input: z.object({
    version: z.number().int().min(1).describe('The settings version you last read.'),
    name: z
      .string()
      .trim()
      .min(1)
      .max(MAX_DECK_NAME)
      .optional()
      .describe('What the deck is called, at the top of every page.'),
    appearance: settingsData.shape.appearance
      .optional()
      .describe('Light, dark, or follow the device.'),
    theme: z.string().min(1).max(100).optional().describe('A theme id from themes_list.'),
    timeZone: z
      .string()
      .max(100)
      .refine(isTimeZone, 'Use a time zone name such as Europe/London.')
      .optional()
      .describe('Decides what day it is, as a name such as Europe/London.'),
    dayStart: z
      .number()
      .int()
      .min(0)
      .max(12)
      .optional()
      .describe('The hour a new day starts. At 4, a task ticked at 2am counts for the day before.'),
    language: settingsData.shape.language
      .unwrap()
      .optional()
      .describe(
        `The language of the page’s own words, or system to follow the browser. ${LANGUAGE_CODES.map((code) => `${code} is ${LANGUAGES[code].name}`).join(', ')}.`,
      ),
    pages: pageChoices
      .min(1)
      .max(PAGES.length)
      .optional()
      .describe(
        'Pages to put first among the pages, in this order, and whether each is shown. Any left out of the list follow as they were. A page that is not shown still opens from search. Use placeOrder to put them among other places.',
      ),
    modulesOff: moduleNames
      .max(SWITCHES.length)
      .optional()
      .describe(
        'Every module that should be off, so an empty list turns all of them on. Do this only if the owner asks. Turning one off removes its page, search results and tools, and keeps its data. Tools that come back may need a reconnection.',
      ),
    dashboardOrder: z
      .array(z.string().min(1).max(100))
      .min(1)
      .max(MAX_ORDER)
      .optional()
      .describe(
        'Ids of dashboards to put first among the dashboards, in this order. Any left out follow as they were. The first dashboard opens with the deck, wherever it is in the side bar.',
      ),
    placeOrder: z
      .array(z.string().min(1).max(100))
      .min(1)
      .max(MAX_PLACE_ORDER)
      .optional()
      .describe(
        'Ids to put first in the side bar, in this order: of dashboards and places, history or settings. Any left out follow as they were. The first four that are shown are always in reach on a phone. Not together with pages or dashboardOrder.',
      ),
    places: z
      .array(placeChange)
      .min(1)
      .max(20)
      .optional()
      .describe('Places to add, change or remove. A new one follows the last page.'),
    comments: settingsData.shape.comments
      .unwrap()
      .optional()
      .describe(
        'Whether the owner and agents can comment on items. Do this only if the owner asks. Turning it off hides the comments and keeps them.',
      ),
  }),
  output: z.object({ settings: settingsSchema }),
  destructive: true,
  async prepare(
    {
      version,
      name,
      appearance,
      theme,
      timeZone,
      dayStart,
      language,
      pages: chosenPages,
      modulesOff,
      dashboardOrder: chosenDashboards,
      placeOrder: chosenPlaces,
      places: placeChanges = [],
      comments,
    },
    { db },
    draft,
  ) {
    const before = await findRecord(db, settingsType, SETTINGS_ID)
    if (theme !== undefined && (await resolveTheme(db, theme)).id !== theme) {
      throw new CommandError('not_found', 'There is no theme with this id. See themes_list.')
    }
    if (chosenPlaces && (chosenPages || chosenDashboards)) {
      throw new CommandError(
        'invalid_input',
        'Send placeOrder alone, or pages and dashboardOrder. It orders all of them.',
      )
    }
    if (chosenDashboards) await checkDashboards(db, chosenDashboards)

    const changed = changePlaces(before.data, placeChanges)
    const { places } = changed
    let { pages } = changed
    let { dashboardOrder } = before.data
    // One that is gone needs no place. An undo brings back the order along with it.
    const isGone = (id: string) =>
      id.startsWith(PLACE_ID) && !places.some((place) => place.id === id)
    let placeOrder = before.data.placeOrder.filter((id) => !isGone(id))

    if (chosenPages) {
      pages = arrangePages([...chosenPages, ...pages])
      placeOrder = reorderWithin(
        placeOrder,
        pages.map(({ page }) => page),
      )
    }
    if (chosenDashboards) {
      dashboardOrder = unique([...chosenDashboards, ...dashboardOrder]).slice(0, MAX_ORDER)
      placeOrder = reorderWithin(placeOrder, dashboardOrder)
    }
    if (chosenPlaces) {
      const pageIds = arrangePagePlaces(pages, places).map(({ id }) => id)
      const known = new Set<string>([...pageIds, ...SYSTEM_PLACES])
      await checkDashboards(
        db,
        chosenPlaces.filter((id) => !known.has(id)),
      )
      const live = (await readDashboards(db, dashboardOrder)).map(({ id }) => id)
      // Those in the trash are in this too, so they keep their place for when they come back.
      const current = orderPlaces(placeOrder, unique([...dashboardOrder, ...live]), pageIds)
      placeOrder = unique([...chosenPlaces, ...current]).slice(0, MAX_PLACE_ORDER)
      dashboardOrder = placeOrder.filter((id) => !known.has(id)).slice(0, MAX_ORDER)
      pages = arrangePages(
        placeOrder.flatMap((id) => arrangePages(pages).filter(({ page }) => page === id)),
      )
    }

    const data = {
      name: name ?? before.data.name,
      appearance: appearance ?? before.data.appearance,
      theme: theme ?? before.data.theme,
      timeZone: timeZone ?? before.data.timeZone,
      dayStart: dayStart ?? before.data.dayStart,
      language: language ?? before.data.language,
      pages,
      modulesOff: modulesOff ? unique(modulesOff) : before.data.modulesOff,
      dashboardOrder,
      placeOrder,
      places,
      comments: comments ?? before.data.comments,
    }
    return {
      summary: 'Changed the settings',
      result: { settings: toSettings(draft.update(settingsType, before, version, data)) },
    }
  },
})
