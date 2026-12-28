import type { ComponentType } from 'react'
import type { Widget } from './api.js'
import type {
  ExportFiles,
  ModuleMeta,
  ModuleScreen,
  ModuleUi,
  ResultType,
  SettingEditor,
  SettingsSection,
} from './deck.js'
import { t } from './language.js'
import { lazyView } from './lazy.js'

const folders = Object.entries(
  import.meta.glob<ModuleMeta>('../modules/*/meta.tsx', { eager: true, import: 'default' }),
).map(([path, meta]) => ({ name: path.split('/').at(-2)!, meta }))
const modules = folders.map(({ meta }) => meta)

const uiLoaders = Object.fromEntries(
  Object.entries(
    import.meta.glob<ModuleUi>('../modules/*/ui.tsx', { import: 'default' }),
  ).map(([path, load]) => [path.split('/').at(-2)!, load]),
)

const loadedUi = new Map<string, Promise<ModuleUi>>()
function loadModuleUi(name: string): Promise<ModuleUi> {
  let pending = loadedUi.get(name)
  if (!pending) {
    const loader = uiLoaders[name]
    if (!loader) return Promise.reject(new Error(`Unknown module: ${name}`))
    pending = loader().catch((error) => {
      loadedUi.delete(name)
      throw error
    })
    loadedUi.set(name, pending)
  }
  return pending
}

const lazyUiPart = <Props extends object>(
  moduleName: string,
  pick: (ui: ModuleUi) => ComponentType<Props> | undefined,
): ComponentType<Props> =>
  lazyView(async () => {
    const ui = await loadModuleUi(moduleName)
    const component = pick(ui)
    if (!component) throw new Error(`Missing UI component in module ${moduleName}`)
    return { default: component }
  })

let off: ReadonlySet<string> = new Set()

/** Follows the settings. The page draws again after each change to them. */
export function setModulesOff(names: readonly string[]) {
  off = new Set(names)
}
export const isModuleOff = (name: string | undefined) => name !== undefined && off.has(name)

/** Those that are turned on, for what the page offers. What it already has uses `modules`. */
const active = () => folders.flatMap(({ name, meta }) => (off.has(name) ? [] : [meta]))
const activeFolders = () => folders.filter(({ name }) => !off.has(name))

const ownerOf = (has: (meta: ModuleMeta) => boolean) => folders.find(({ meta }) => has(meta))?.name
export const moduleOfWidget = (type: string) =>
  ownerOf(({ widgets }) => widgets?.includes(type) === true)
export const moduleOfRecord = (type: string) => ownerOf(({ results }) => !!results?.[type])

export const widgetComponents: Record<string, ComponentType<{ widget: Widget<any> }>> =
  Object.fromEntries(
    folders.flatMap(({ name, meta }) =>
      (meta.widgets ?? []).map((type) => [
        type,
        lazyUiPart<{ widget: Widget<any> }>(name, (ui) => ui.widgets?.[type]),
      ]),
    ),
  )

export const moreAddresses = Object.assign({}, ...modules.map(({ more }) => more)) as NonNullable<
  ModuleMeta['more']
>

export const screens: ModuleScreen[] = modules.flatMap(({ screen }) =>
  screen ? [{ ...screen, component: lazyView(screen.load) }] : [],
)

/** What the owner knows a module as: the name of its page, or of its part of Settings. */
export function moduleTitle(name: string): string {
  const meta = folders.find((folder) => folder.name === name)?.meta
  const title = meta?.title ?? meta?.screen?.title ?? meta?.settings?.title
  return title ? t(title) : name
}

export const resultTypes: Record<string, ResultType> = Object.fromEntries(
  folders.flatMap(({ name, meta }) =>
    Object.entries(meta.results ?? {}).map(([type, result]): [string, ResultType] => [
      type,
      {
        label: result.label,
        ...(result.address && { address: result.address }),
        ...(result.hasDialog && {
          dialog: lazyUiPart<{ id: string; onClose: () => void }>(
            name,
            (ui) => ui.dialogs?.[type],
          ),
        }),
      },
    ]),
  ),
)

/** The picture of the page that each type of record belongs to. */
export const typeIcons: Record<string, ModuleScreen['icon']> = Object.fromEntries(
  modules.flatMap(({ results, screen }) =>
    screen ? Object.keys(results ?? {}).map((type) => [type, screen.icon]) : [],
  ),
)

export const quickAdds = () =>
  active()
    .flatMap(({ quickAdd }) => quickAdd ?? [])
    .sort((a, b) => a.order - b.order)

export const settingEditors: Record<string, SettingEditor> = Object.fromEntries(
  folders.flatMap(({ name, meta }) =>
    (meta.editors ?? []).map((editor) => [
      editor,
      lazyUiPart(name, (ui) => ui.editors?.[editor]) as SettingEditor,
    ]),
  ),
)

const namer = folders.find(({ meta }) => meta.useNamedValues)

/** Without a module for it, or while that is off, there are no values. */
export const useNamedValues: NonNullable<ModuleMeta['useNamedValues']> = (wanted) =>
  // Always the same hook, so that turning the module off does not change their order.
  (namer?.meta.useNamedValues ?? noValues)(isModuleOff(namer?.name) ? [] : wanted)
const noValues = () => ({})

const skyReader = folders.find(({ meta }) => meta.useSky)

/** Null without a module for it, or while that is off. */
export const useSky: NonNullable<ModuleMeta['useSky']> = (wanted) =>
  (skyReader?.meta.useSky ?? noSky)(wanted && !isModuleOff(skyReader?.name))
const noSky = () => null

const allSettingsSections = folders.flatMap(({ name, meta }) =>
  meta.settings
    ? [{ name, section: { ...meta.settings, component: lazyView(meta.settings.load) } as SettingsSection }]
    : [],
)
export const settingsSections = () =>
  allSettingsSections.flatMap(({ name, section }) => (off.has(name) ? [] : [section]))

export const addPicture = () => active().find((meta) => meta.addPicture)?.addPicture

export const makeTask = () => active().find((meta) => meta.makeTask)?.makeTask

const allDayItems = folders.flatMap(({ name, meta }) =>
  meta.hasDayItems
    ? [{ name, component: lazyUiPart<{ date: string }>(name, (ui) => ui.dayItems) }]
    : [],
)
export const dayItems = () =>
  allDayItems.flatMap(({ name, component }) => (off.has(name) ? [] : [component]))

export const dayPages = () => active().flatMap(({ dayPage }) => dayPage ?? [])

/** Loads export handlers on demand when the owner downloads their data. */
export async function loadExporters(): Promise<ExportFiles[]> {
  return Promise.all(
    modules.flatMap(({ loadExportFiles }) => (loadExportFiles ? [loadExportFiles()] : [])),
  )
}

export const linkTargets = () => activeFolders().flatMap(({ meta }) => meta.linkTargets ?? [])

/** Widget types whose title the dashboard leaves out. */
export const ownTitles = new Set(modules.flatMap(({ ownTitle }) => ownTitle ?? []))
