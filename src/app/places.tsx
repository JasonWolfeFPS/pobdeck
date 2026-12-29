import { History, LayoutDashboard, Settings2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { orderPlaces, type PagePlace } from '../shared/pages.js'
import type { DashboardInfo, Settings } from './api.js'
import type { Badge, ModuleScreen, ScreenPlace } from './deck.js'
import { Icon } from './icons.js'
import { t } from './language.js'
import { isModuleOff, screens } from './modules.js'

/** Anything the side bar can go to. */
export interface Place {
  /** That of a dashboard, a page or an added place, or `history` or `settings`. */
  id: string
  kind: 'dashboard' | 'page' | 'system'
  /** What follows the # to open it. */
  address: string
  label: string
  icon: ReactNode
  /** False if it is left out of the side bar. It can still be opened. */
  shown: boolean
  useBadge?: () => Badge | null
  /** For a page: which module's, and what it shows. */
  page?: { screen: ModuleScreen; saved: PagePlace; at: ScreenPlace }
}

const SYSTEM: Record<string, () => Place> = {
  history: () => ({
    id: 'history',
    kind: 'system',
    address: '/history',
    label: t('History'),
    icon: <History />,
    shown: true,
  }),
  settings: () => ({
    id: 'settings',
    kind: 'system',
    address: '/settings',
    label: t('Settings'),
    icon: <Settings2 />,
    shown: true,
  }),
}

const dashboardPlace = ({ id, name, icon }: DashboardInfo): Place => ({
  id,
  kind: 'dashboard',
  address: id,
  label: name,
  icon: icon ? <Icon name={icon} /> : <LayoutDashboard />,
  shown: true,
})

function pagePlace(saved: PagePlace): Place | undefined {
  const screen = screens.find(({ name }) => name === saved.page)
  if (!screen) return undefined
  const { id, page, settings } = saved
  const { icon: Drawing, useBadge } = screen
  const label = saved.name || t(screen.title)
  const at: ScreenPlace = { id, name: label, usual: id === page, settings }
  return {
    id,
    kind: 'page',
    address: `/${id}`,
    label,
    icon: saved.icon ? <Icon name={saved.icon} /> : <Drawing />,
    shown: saved.shown,
    ...(useBadge && { useBadge: () => useBadge(at) }),
    page: { screen, saved, at },
  }
}

/** Every place in the owner's order, with those that are left out or belong to a module that is off. */
export function allPlaces(
  dashboards: readonly DashboardInfo[],
  { places, placeOrder }: Pick<Settings, 'places' | 'placeOrder'>,
): Place[] {
  const known = new Map<string, Place>()
  for (const dashboard of dashboards) known.set(dashboard.id, dashboardPlace(dashboard))
  for (const saved of places) {
    const place = pagePlace(saved)
    if (place) known.set(saved.id, place)
  }
  for (const [id, make] of Object.entries(SYSTEM)) known.set(id, make())
  const order = orderPlaces(
    placeOrder,
    dashboards.map(({ id }) => id),
    places.map(({ id }) => id),
  )
  return order.flatMap((id) => known.get(id) ?? [])
}

/** Whether a place can be opened. Those of a module that is off cannot. */
export const isOpenable = ({ page }: Place) => !isModuleOff(page?.screen.name)
