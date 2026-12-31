import { z } from 'zod'
import {
  COLUMNS,
  findSpace,
  isWideArranged,
  LAYOUTS,
  MAX_HEIGHT,
  MIN_SIZE,
  phoneLayout,
  settle,
  wideLayout,
  type Layout,
  type Placed,
} from '../../shared/grid.js'
import { LABEL_COLOURS } from '../../shared/colours.js'
import { ICON_BY_NAME } from '../../shared/page-icons.js'
import { HEIGHTS, STYLES, type Height } from '../../shared/look.js'
import { findWidgetType, modules, moduleOfWidget, widgetTypes } from '../registry.js'
import {
  dashboardSchema,
  dashboardsFromRows,
  dashboardType,
  prepareDashboards,
  readDashboards,
} from './dashboards.js'
import { defineRead, defineWrite } from './define.js'
import { CommandError } from './errors.js'
import { iconName, savedIcon } from './icons.js'
import { orNull } from './nullable.js'
import { checkModuleOn, readSettings } from './settings.js'
import {
  type Draft,
  findRecord,
  findRecords,
  listRecords,
  parseRows,
  prepareListRecords,
  recordFields,
  type RecordType,
  type Row,
  type StoredRecord,
} from './store.js'

const MAX_WIDGETS = 100
// Every dashboard's widgets are read together.
const MAX_ALL_WIDGETS = 2000

const boxWithin = (columns: number) =>
  z
    .object({
      x: z
        .number()
        .int()
        .min(0)
        .max(columns - MIN_SIZE)
        .describe('Column of the left edge.'),
      y: z.number().int().min(0).max(1000).describe('Row of the top edge.'),
      w: z.number().int().min(MIN_SIZE).max(columns).describe('Width in columns.'),
      h: z
        .number()
        .int()
        .min(MIN_SIZE)
        .max(MAX_HEIGHT)
        .describe('Height in rows, about 5rem each.'),
    })
    .refine(({ x, w }) => x + w <= columns, `x plus w must be ${columns} or less.`)
const position = boxWithin(COLUMNS.desktop)
/** A field of its own wherever a tool returns it, as agents were told that others stop at 12. */
const widePosition = boxWithin(COLUMNS.wide)

const settings = z.record(z.string(), z.unknown())
const title = z.string().trim().max(100)

const height = z
  .enum(HEIGHTS)
  .describe(
    'fit makes it as tall as its content, and its height in rows is then only a guess. fixed uses the height in rows, and scrolls. page fills the space left on the page: the free columns beside it, and down to the bottom of the window, less any widgets below it.',
  )
const style = z
  .enum(STYLES)
  .describe('card is a box. highlight is a coloured box, for one or two. plain has no box.')
const icon = iconName.describe(`Shown beside the title. ${ICON_BY_NAME}`)
const colour = z.enum(LABEL_COLOURS).describe('The colour of its icon.')

/** What a tool can set. */
const look = {
  height: height.optional(),
  style: style.optional(),
  icon: orNull(icon).optional(),
  colour: colour.optional(),
}
type Look = z.infer<z.ZodObject<typeof look>>

const widgetData = z.object({
  // Widgets saved before there were several dashboards have none.
  dashboard: z.string().default('home').describe('The id of its dashboard.'),
  type: z.string(),
  title: z.string(),
  settings,
  position: position.describe('Its place on a desktop, 12 columns wide.'),
  phone: position.optional().describe('Its place on a phone, 4 columns wide.'),
  wide: widePosition
    .optional()
    .describe(
      'Its place in a window of 128rem or more, 24 columns wide. Follows its place on a desktop until that layout is arranged.',
    ),
  // Widgets saved before these existed have none.
  height: height.optional(),
  style: style.optional(),
  icon: savedIcon.optional(),
  colour: colour.optional(),
})
export type WidgetData = z.infer<typeof widgetData>
type StoredWidget = StoredRecord<WidgetData>

const DASHBOARD_ID = "COALESCE(data ->> 'dashboard', 'home')"

export const widgetType: RecordType<WidgetData> = {
  name: 'widget',
  table: 'widgets',
  schema: widgetData,
  title: ({ type, title, settings }) =>
    title || findWidgetType(type)?.label?.(settings) || findWidgetType(type)?.title || type,
  notSearched: [
    '$.settings.character',
    '$.settings.rooms',
    '$.type',
    '$.dashboard',
    '$.height',
    '$.style',
    '$.icon',
    '$.colour',
  ],
  visible: `${DASHBOARD_ID} IN (SELECT id FROM dashboards WHERE deleted_at IS NULL)`,
  belongsTo: { types: ['dashboard'], id: DASHBOARD_ID, of: ({ dashboard }) => dashboard },
  needsRoom: (now, before) => sizeOf(before.settings) > sizeOf(now.settings),
  async checkRestore(db, back, draft) {
    const groups = Map.groupBy(back, ({ data }) => data.dashboard)
    const [dashboards, widgets] = await Promise.all([
      findRecords(db, dashboardType, [...groups.keys()]),
      loadWidgets(db),
    ])
    const mine = new Map(widgets.map((widget) => [widget.id, widget]))
    const trashed = new Set(draft.trashed(widgetType))
    const others = widgets.filter(
      ({ id }) => !trashed.has(id) && !back.some((widget) => widget.id === id),
    )
    for (const { id, deletedAt } of draft.after(dashboardType, dashboards)) {
      if (deletedAt !== null) {
        throw new CommandError('conflict', 'Its dashboard is in the trash. Restore that first.')
      }
      const there = others.filter(({ data }) => data.dashboard === id).length
      if (there + groups.get(id)!.length > MAX_WIDGETS) {
        throw new CommandError('conflict', `A dashboard holds up to ${MAX_WIDGETS} widgets.`)
      }
    }
    const adding = back.map(({ id, data }) => {
      const live = mine.get(id)
      return sizeOf(data.settings) - (live ? sizeOf(live.data.settings) : 0)
    })
    const freed = [...trashed].map((id) => sizeOf(mine.get(id)?.data.settings ?? {}))
    await checkSize(
      db,
      [...adding, ...freed.map((size) => -size)].reduce((sum, size) => sum + size, 0),
    )
  },
}

/** Every widget is read at once, so what all their settings hold together has a limit. */
const MAX_SETTINGS = 5_000_000
const sizeOf = (value: unknown) => JSON.stringify(value).length

async function checkSize(db: D1Database, adding: number) {
  // Few come close to this, so most need no look at the others.
  if (adding < 2000) return
  const size = await db
    .prepare('SELECT SUM(LENGTH(data)) AS size FROM widgets WHERE deleted_at IS NULL')
    .first<number | null>('size')
  if ((size ?? 0) + adding > MAX_SETTINGS) {
    throw new CommandError(
      'conflict',
      'The widgets on this deck hold too much. Put long text in notes, or delete some widgets.',
    )
  }
}

const widgetSchema = widgetData.extend(recordFields)

export const defaultHeight = (type: string): Height =>
  findWidgetType(type)?.fills ? 'fixed' : 'fit'

const toWidget = ({ data, ...record }: StoredWidget) =>
  widgetSchema.parse({ ...record, height: defaultHeight(data.type), style: 'card', ...data })

const advice = z
  .array(z.string())
  .optional()
  .describe('What could be better. It is saved all the same. Left out if there is nothing.')
/** Advice about files that are new. What was there before has had its advice. */
function adviseOn(widgets: { type: string; settings: Record<string, unknown> }[], before = {}) {
  const found = widgets.flatMap(({ type, settings }) => {
    const { files = [], advise } = findWidgetType(type) ?? {}
    const isNew = files.some((name) => settings[name] !== (before as typeof settings)[name])
    return isNew && advise ? advise(settings) : []
  })
  return found.length > 0 ? { advice: found } : {}
}

/** A widget as an agent sees it beside others. `record_read` gives all of it. */
export const briefly = (widget: z.infer<typeof widgetSchema>) => {
  const brief = findWidgetType(widget.type)?.brief
  return brief ? { ...widget, settings: brief(widget.settings) } : widget
}

function applyLook(
  type: string,
  data: WidgetData,
  { height, style, icon, colour }: Look,
): WidgetData {
  if (height === 'fit' && findWidgetType(type)?.fills) {
    throw new CommandError(
      'invalid_input',
      `A widget of type ${type} fills its box, so its height must be fixed or page.`,
    )
  }
  const next = { ...data }
  if (height) next.height = height
  if (style) next.style = style
  if (icon) next.icon = icon
  if (icon === null) delete next.icon
  if (colour) next.colour = colour
  return next
}

function layoutOf(widgets: StoredWidget[], layout: Layout): Placed[] {
  const all = widgets.map(({ id, data }) => ({ id, ...data }))
  if (layout === 'phone') return phoneLayout(all)
  if (layout === 'wide') return wideLayout(all)
  return settle(all.map(({ id, position }) => ({ id, ...position })))
}

const boxesOf = (widgets: StoredWidget[], layout: Layout) =>
  new Map(layoutOf(widgets, layout).map(({ id, ...box }) => [id, box]))

/** The field of a widget that has its place in each layout. */
const FIELDS = { desktop: 'position', phone: 'phone', wide: 'wide' } as const

const loadWidgets = (db: D1Database) => listRecords(db, widgetType, 'live', MAX_ALL_WIDGETS)

const loadDashboard = async (db: D1Database, dashboard: string) =>
  (await loadWidgets(db)).filter((widget) => widget.data.dashboard === dashboard)

export const dashboardWithWidgets = dashboardSchema.extend({
  wideArranged: z
    .boolean()
    .describe('Whether its wide layout has been arranged. Until then, it follows the desktop.'),
  widgets: z.array(widgetSchema),
})

export const prepareDeck = (db: D1Database) =>
  [prepareDashboards(db), prepareListRecords(db, widgetType, 'live', MAX_ALL_WIDGETS)] as const

export function deckFromRows(
  dashboardRows: readonly Row[],
  widgetRows: readonly Row[],
  order: readonly string[],
) {
  const dashboards = dashboardsFromRows(dashboardRows, order)
  const all = parseRows(widgetType, widgetRows)
  return dashboards.map((dashboard) => {
    const widgets = all.filter((widget) => widget.data.dashboard === dashboard.id)
    const phone = boxesOf(widgets, 'phone')
    const wide = boxesOf(widgets, 'wide')
    return {
      ...dashboard,
      wideArranged: isWideArranged(widgets.map(({ data }) => data)),
      widgets: layoutOf(widgets, 'desktop').map(({ id, ...position }) => ({
        ...toWidget(widgets.find((widget) => widget.id === id)!),
        position,
        phone: phone.get(id),
        wide: wide.get(id),
      })),
    }
  })
}

async function checkDashboard(db: D1Database, id: string) {
  if ((await findRecord(db, dashboardType, id)).deletedAt !== null) {
    throw new CommandError('conflict', 'This dashboard is in the trash. Restore it first.')
  }
}

/** Saves the position of each widget that has moved, skipping new ones. */
function savePositions(
  draft: Draft,
  widgets: StoredWidget[],
  boxes: Placed[],
  layout: Layout,
  heights: ReadonlyMap<string, Height> = new Map(),
) {
  const field = FIELDS[layout]
  const versions = new Map(widgets.map(({ id, version }) => [id, version]))
  for (const { id, ...position } of boxes) {
    const widget = widgets.find((candidate) => candidate.id === id)
    if (!widget) continue
    const saved = widget.data[field]
    const height = heights.get(id)
    if (
      !height &&
      saved &&
      (['x', 'y', 'w', 'h'] as const).every((key) => saved[key] === position[key])
    ) {
      continue
    }
    const data = { ...widget.data, [field]: position, ...(height && { height }) }
    versions.set(id, draft.set(widgetType, widget, { data, deletedAt: null }).version)
  }
  return versions
}

export function checkSettings(
  type: string,
  given: Record<string, unknown>,
  before: Record<string, unknown> = {},
): Record<string, unknown> {
  const definition = findWidgetType(type)
  if (!definition) {
    throw new CommandError('invalid_input', `This deck has no ${type} widget.`)
  }
  const same = (definition.files ?? []).filter(
    (name) => before[name] && given[name] === before[name],
  )
  const value = Object.fromEntries(Object.entries(given).filter(([name]) => !same.includes(name)))
  const result = definition.settings.safeParse(value)
  if (result.success) {
    return { ...result.data, ...Object.fromEntries(same.map((name) => [name, before[name]])) }
  }
  const problems = result.error.issues.map((issue) =>
    issue.path.length ? `${issue.path.join('.')}: ${issue.message}` : issue.message,
  )
  throw new CommandError('invalid_input', 'The {type} settings are not valid. {problems}', {
    type,
    problems: problems.join(' '),
  })
}

// Agents cannot see the page, so this tells them what works on it.
const ADVICE = [
  'Give the page a main part and a side part, such as 8 and 4 columns, instead of many boxes of the same size.',
  'Put what needs the owner first. Put small extras last, or at the side.',
  'Keep the height as fit where canFit is true, so nothing is cut off or half empty.',
  'For one widget that should fill a dashboard, such as a room or an embed, set its height to page.',
  'Give the main widgets an icon. Use few colours, each with one meaning: teal, violet and pink for groups, as amber, green and blue already mean a status.',
  'Split a long list into groups, with a widget for each, two across.',
  'Use the widget made for the content: agenda for anything with a date, tracker_items for things you follow, number for a figure. Use custom HTML only for what no other widget can show.',
  'With several tracker_items widgets, put a tracker_filter above them.',
  'Do not repeat a widget’s title in its content.',
  'Three or four small number widgets of the same width look good in a row.',
]

/** The directions for a type, or how to ask for each if there are several. */
function guideOf(
  type: string,
  guide: (() => string) | Record<string, () => string>,
  part: string | undefined,
) {
  if (typeof guide === 'function') return guide()
  if (part !== undefined) return guide[part]!()
  const ways = Object.keys(guide).map((name) => `\`${type}:${name}\``)
  return `There are ${ways.length} guides, and they are long, so each comes by itself. Call widget_types again with \`type\` set to ${ways.join(' or ')}, whichever you need, and follow it.`
}

/** What agents read, and what the page makes a form from. */
const formSchema = (schema: z.ZodObject) =>
  z.toJSONSchema(schema, { io: 'input' }) as Record<string, unknown>

export const widgetTypesList = defineRead({
  name: 'widget_types',
  title: 'List widget types',
  description:
    'List the kinds of widget this deck has, with a JSON schema for the settings of each. It also has advice on layout. Read this before adding or changing widgets. With a type, it lists only that one, with its directions if it has some.',
  input: z.object({
    type: z.string().max(50).optional().describe('Leave out for every type.'),
  }),
  output: z.object({
    columns: z
      .object({ desktop: z.number().int(), phone: z.number().int(), wide: z.number().int() })
      .describe('How many columns each layout has.'),
    advice: z.array(z.string()).describe('How to make a dashboard that looks good.'),
    types: z.array(
      z.object({
        type: z.string(),
        title: z.string(),
        description: z.string(),
        defaultSize: z.object({ w: z.number().int(), h: z.number().int() }),
        defaultStyle: z.enum(STYLES),
        canFit: z.boolean().describe('Whether its height can be fit.'),
        settings: settings.describe('JSON schema for the settings.'),
        guide: z.string().optional().describe('Directions for making what its settings need.'),
      }),
    ),
    places: z
      .array(
        z.object({
          page: z.string(),
          description: z.string(),
          settings: settings.describe('JSON schema for the settings.'),
        }),
      )
      .optional()
      .describe(
        'Pages that settings_update can add to the side bar as places of their own. Left out if one type was asked for.',
      ),
  }),
  async run({ type: wanted }, { db }) {
    const off = new Set<string | undefined>((await readSettings(db)).modulesOff)
    const offered = widgetTypes.filter(({ type }) => !off.has(moduleOfWidget(type)))
    // A type with several guides has each under a name of its own, such as `room:rooms`.
    const [name, part] = wanted?.split(':') ?? []
    const listed = wanted
      ? offered.filter(
          ({ type, guide }) =>
            type === name &&
            (part === undefined || (typeof guide === 'object' && Object.hasOwn(guide, part))),
        )
      : offered
    if (listed.length === 0) {
      throw new CommandError('invalid_input', `This deck has no ${wanted} widget.`)
    }
    return {
      columns: COLUMNS,
      advice: ADVICE,
      types: listed.map(({ type, title, description, size, style, fills, settings, guide }) => ({
        type,
        title,
        description,
        defaultSize: size,
        defaultStyle: style ?? 'card',
        canFit: !fills,
        settings: formSchema(settings),
        ...(wanted && guide && { guide: guideOf(type, guide, part) }),
      })),
      ...(!wanted && {
        places: modules.flatMap(({ name, place }) =>
          place && !off.has(name)
            ? [{ page: name, description: place.description, settings: formSchema(place.settings) }]
            : [],
        ),
      }),
    }
  },
})

/** Some settings are files, and the page sends all the settings of a widget together. */
const MOST_BYTES = 256 * 1024

export const widgetsAdd = defineWrite({
  name: 'widgets_add',
  title: 'Add widgets',
  description:
    'Add one or more widgets to a dashboard as a single change, so one undo removes them all. Read widget_types first for the settings each type takes. Leave out position to use the next free space, and height to fit the content where possible. Other widgets move down to make room. On a phone, new widgets go at the bottom.',
  input: z.object({
    dashboard: z
      .string()
      .min(1)
      .max(100)
      .optional()
      .describe('The id of the dashboard. Leave out for the first one.'),
    widgets: z
      .array(
        z.object({
          type: z.enum(widgetTypes.map(({ type }) => type)),
          title: title.default('').describe('Shown above the widget. Leave empty for none.'),
          settings: settings.describe('As described by widget_types.'),
          position: position.optional(),
          ...look,
        }),
      )
      .min(1)
      .max(20),
  }),
  output: z.object({ widgets: z.array(widgetSchema), advice }),
  forAgents: (result) => ({ ...result, widgets: result.widgets.map(briefly) }),
  destructive: false,
  // An embed asks another site for its page.
  openWorld: true,
  maxBytes: MOST_BYTES,
  async prepare({ dashboard: chosen, widgets: added }, { db }, draft) {
    await checkModuleOn(db, ...added.map(({ type }) => moduleOfWidget(type)))
    const dashboard =
      chosen ?? (await readDashboards(db, (await readSettings(db)).dashboardOrder))[0]?.id
    if (dashboard === undefined) {
      throw new CommandError('conflict', 'This deck has no dashboard. Add one first.')
    }
    await checkDashboard(db, dashboard)
    const existing = await loadDashboard(db, dashboard)
    if (existing.length + added.length > MAX_WIDGETS) {
      throw new CommandError('conflict', `A dashboard holds up to ${MAX_WIDGETS} widgets.`)
    }
    const planned = added.map((widget) => ({
      ...widget,
      id: crypto.randomUUID(),
      settings: checkSettings(widget.type, widget.settings),
    }))
    await checkSize(db, sizeOf(planned.map(({ settings }) => settings)))

    let layout = layoutOf(existing, 'desktop')
    const positioned = planned.flatMap(({ id, position }) =>
      position ? [{ id, ...position }] : [],
    )
    if (positioned.length) {
      layout = settle([...layout, ...positioned], new Set(positioned.map(({ id }) => id)))
      savePositions(draft, existing, layout, 'desktop')
    }
    for (const { id, type, position } of planned) {
      if (position) continue
      const { size } = findWidgetType(type)!
      layout.push({ id, ...findSpace(layout, size, COLUMNS.desktop) })
    }

    const created = planned.map(({ id, type, title, settings, ...chosen }) => {
      const { id: _id, ...position } = layout.find((box) => box.id === id)!
      const data: WidgetData = applyLook(
        type,
        { dashboard, type, title, settings, position },
        {
          ...chosen,
          height: chosen.height ?? defaultHeight(type),
          style: chosen.style ?? findWidgetType(type)!.style,
        },
      )
      return toWidget(draft.create(widgetType, data, id))
    })
    return {
      summary: created.length === 1 ? 'Added a widget' : `Added ${created.length} widgets`,
      result: { widgets: created, ...adviseOn(created) },
    }
  },
})

const target = {
  id: z.string().min(1).max(100).describe('The id of the widget.'),
  version: z.number().int().min(1).describe('The version you last read.'),
}

export const widgetUpdate = defineWrite({
  name: 'widget_update',
  title: 'Edit a widget',
  description:
    'Change the title, settings or look of one widget. Read it with deck_overview first and pass its version. Send only the settings to change; the rest stay as they are. Pass a dashboard id to move it to another dashboard. Use dashboard_arrange to move or resize it.',
  input: z.object({
    ...target,
    title: title.optional(),
    settings: settings.optional(),
    dashboard: z.string().min(1).max(100).optional(),
    ...look,
  }),
  output: z.object({ widget: widgetSchema, advice }),
  forAgents: (result) => ({ ...result, widget: briefly(result.widget) }),
  destructive: true,
  // An embed asks another site for its page.
  openWorld: true,
  maxBytes: MOST_BYTES,
  async prepare({ id, version, title, settings, dashboard, ...changes }, { db }, draft) {
    const before = await findRecord(db, widgetType, id)
    const data: WidgetData = {
      ...applyLook(before.data.type, before.data, changes),
      title: title ?? before.data.title,
      settings: settings
        ? checkSettings(
            before.data.type,
            { ...before.data.settings, ...settings },
            before.data.settings,
          )
        : before.data.settings,
    }
    await checkSize(db, sizeOf(data.settings) - sizeOf(before.data.settings))
    if (dashboard !== undefined && dashboard !== data.dashboard) {
      await checkDashboard(db, dashboard)
      const others = await loadDashboard(db, dashboard)
      if (others.length >= MAX_WIDGETS) {
        throw new CommandError('conflict', `A dashboard holds up to ${MAX_WIDGETS} widgets.`)
      }
      data.dashboard = dashboard
      data.position = findSpace(layoutOf(others, 'desktop'), data.position, COLUMNS.desktop)
      delete data.phone
      delete data.wide
    }
    return {
      summary: 'Edited a widget',
      result: {
        widget: toWidget(draft.update(widgetType, before, version, data)),
        ...adviseOn([data], before.data.settings),
      },
    }
  },
})

export const widgetDelete = defineWrite({
  name: 'widget_delete',
  title: 'Delete a widget',
  description:
    'Move one widget to the trash. Read it with deck_overview first and pass its version. It can be restored with undo or trash_restore.',
  input: z.object(target),
  output: z.object({ id: z.string() }),
  destructive: true,
  async prepare({ id, version }, { db }, draft) {
    draft.trash(widgetType, await findRecord(db, widgetType, id), version)
    return { summary: 'Deleted a widget', result: { id } }
  },
})

export const dashboardArrange = defineWrite({
  name: 'dashboard_arrange',
  title: 'Move and resize widgets',
  description:
    'Move or resize widgets on one dashboard as a single change. The desktop layout has 12 columns, the phone layout has 4, and the wide layout, for windows of 128rem or more, has 24. Changing one leaves the others alone, except that the wide one follows the desktop until it is first arranged. Read their positions and versions with deck_overview first, and send only the ones to move. Widgets float upwards to fill gaps, and others move down to make room. On the page, widgets with a fit height take only the space they need, and those below follow.',
  input: z.object({
    layout: z.enum(LAYOUTS).default('desktop'),
    widgets: z
      .array(z.object({ ...target, position: widePosition, height: height.optional() }))
      .min(1)
      .max(MAX_WIDGETS),
  }),
  output: z.object({
    widgets: z
      .array(
        z.object({
          id: z.string(),
          version: z.number().int(),
          position: position.describe('Its place in the layout, or on a desktop if that was wide.'),
          wide: widePosition.optional().describe('Its place in the layout, if that was wide.'),
        }),
      )
      .describe('The whole new layout, with the versions to pass if you arrange another one next.'),
  }),
  destructive: true,
  async prepare({ layout, widgets: moves }, { db }, draft) {
    const columns = COLUMNS[layout]
    if (moves.some(({ position: { x, w } }) => x + w > columns)) {
      throw new CommandError(
        'invalid_input',
        `In the ${layout} layout, x plus w must be ${columns} or less.`,
      )
    }
    const { dashboard } = (await findRecord(db, widgetType, moves[0]!.id)).data
    const widgets = await loadDashboard(db, dashboard)
    const boxes = new Map(layoutOf(widgets, layout).map((box) => [box.id, box]))
    const heights = new Map<string, Height>()
    for (const { id, version, position, height } of moves) {
      const widget =
        widgets.find((candidate) => candidate.id === id) ?? (await findRecord(db, widgetType, id))
      draft.check(widgetType, widget, version)
      if (widget.data.dashboard !== dashboard) {
        throw new CommandError('invalid_input', 'These widgets are on different dashboards.')
      }
      boxes.set(id, { id, ...position })
      if (height && height !== (widget.data.height ?? defaultHeight(widget.data.type))) {
        applyLook(widget.data.type, widget.data, { height })
        heights.set(id, height)
      }
    }
    const arranged = settle([...boxes.values()], new Set(moves.map(({ id }) => id)))
    const versions = savePositions(draft, widgets, arranged, layout, heights)
    if (draft.isEmpty) {
      throw new CommandError('conflict', 'The widgets are already in those positions.')
    }
    const desktop = layout === 'wide' ? boxesOf(widgets, 'desktop') : null
    return {
      summary: moves.length === 1 ? 'Moved a widget' : 'Rearranged the dashboard',
      result: {
        widgets: arranged.map(({ id, ...box }) => ({
          id,
          version: versions.get(id)!,
          ...(desktop ? { position: desktop.get(id)!, wide: box } : { position: box }),
        })),
      },
    }
  },
})
