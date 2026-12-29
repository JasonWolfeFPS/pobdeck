import { z } from 'zod'
import { LANGUAGE_CODES } from '../../shared/language.js'
import { todayIn } from '../../shared/dates.js'
import { arrangePagePlaces, arrangePages, PAGES, SWITCHES } from '../../shared/pages.js'
import { CommandError } from './errors.js'
import { savedIcon } from './icons.js'
import { findRecord, recordFields, type RecordType, type StoredRecord } from './store.js'

export const SETTINGS_ID = 'deck'

const savedPlace = z.object({
  id: z.string(),
  page: z.string(),
  name: z.string().optional(),
  icon: savedIcon.optional(),
  shown: z.boolean().default(true),
  settings: z.record(z.string(), z.unknown()).default({}),
})

export const settingsData = z.object({
  // Settings saved before a deck could be named have none.
  name: z.string().default('My Deck'),
  appearance: z.enum(['system', 'light', 'dark']),
  // Settings saved before themes existed have none.
  theme: z.string().default('fun'),
  // Settings saved before there were tasks have neither of these.
  timeZone: z.string().default('Europe/London'),
  dayStart: z.number().int().default(0),
  // Settings saved before there was a choice of language have none.
  language: z.enum(['system', ...LANGUAGE_CODES]).default('system'),
  // Settings saved before the side bar have none. A page can go from a later version, so its name
  // is only checked when it is chosen.
  pages: z.array(z.object({ page: z.string(), shown: z.boolean() })).default([]),
  // Neither is in settings saved before modules could be turned off and dashboards moved.
  modulesOff: z.array(z.string()).default([]),
  dashboardOrder: z.array(z.string()).default([]),
  // Neither is in settings saved before the side bar was one list. With no order there are the
  // dashboards, then the pages. The two older lists are kept in step with it.
  placeOrder: z.array(z.string()).default([]),
  places: z.array(savedPlace).default([]),
  // Settings saved before there were comments have none.
  comments: z.boolean().default(false),
})
export type SettingsData = z.infer<typeof settingsData>

export const settingsType: RecordType<SettingsData> = {
  name: 'settings',
  table: 'settings',
  schema: settingsData,
  title: ({ name }) => name,
}

export const agentEmailData = z.object({
  name: z.string(),
  to: z.string(),
  from: z.string(),
  // A deck that had addresses before there was a switch keeps sending.
  on: z.boolean().default(true),
})

export const agentEmailType: RecordType<z.infer<typeof agentEmailData>> = {
  name: 'agent_email',
  table: 'agent_email',
  schema: agentEmailData,
  title: () => 'Email to your agent',
  unlisted: true,
  ownerOnly: true,
  pageOnly: true,
}

export const moduleNames = z.array(z.enum(SWITCHES))
const isModule = (name: string) => (SWITCHES as readonly string[]).includes(name)

export const pageChoices = z.array(z.object({ page: z.enum(PAGES), shown: z.boolean() }))

export const settingsSchema = settingsData.extend({
  pages: pageChoices.describe('The pages in the side bar, in order, with any that are left out.'),
  modulesOff: moduleNames.describe(
    'Modules the owner has turned off. Their tools, search results and new widgets are not available, and their data is kept.',
  ),
  dashboardOrder: z
    .array(z.string())
    .describe('Ids of dashboards that have been placed, in order. Others follow, oldest first.'),
  placeOrder: z
    .array(z.string())
    .describe(
      'The order of the whole side bar: ids of dashboards and of places, history and settings. Any not in it follow the last of their kind. Empty until something is moved, for dashboards and then pages.',
    ),
  places: z
    .array(savedPlace.extend({ page: z.enum(PAGES) }))
    .describe(
      'The pages of modules in the side bar. The usual one of each page has the name of the page as its id. Others were added, and their settings say what they show.',
    ),
  version: recordFields.version,
  updatedAt: recordFields.updatedAt,
  updatedBy: recordFields.updatedBy,
})

export const toSettings = ({ data, ...record }: StoredRecord<SettingsData>) =>
  settingsSchema.parse({
    ...record,
    ...data,
    pages: arrangePages(data.pages),
    places: arrangePagePlaces(data.pages, data.places),
    // A module can go from a later version.
    modulesOff: data.modulesOff.filter(isModule),
  })

export const readSettings = async (db: D1Database) =>
  toSettings(await findRecord(db, settingsType, SETTINGS_ID))

/** Refuses what belongs to a module that is off. `module` is undefined for the core's own. */
export async function checkModuleOn(db: D1Database, ...names: (string | undefined)[]) {
  const wanted = new Set(names.filter((name) => name !== undefined))
  if (wanted.size === 0) return
  const off = (await readSettings(db)).modulesOff.find((name) => wanted.has(name))
  if (off) throw new CommandError('conflict', TURNED_OFF, { module: off })
}
const TURNED_OFF =
  'The {module} module is turned off. The owner can turn it on in Settings, under General.'

/** Today's date for the owner, wherever the Worker or the agent is. */
export async function readToday(db: D1Database, now: string): Promise<string> {
  return todayIn(await readSettings(db), new Date(now))
}
