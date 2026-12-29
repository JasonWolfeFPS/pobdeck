import { Menu as MenuIcon, PanelLeft, Plus, Search } from 'lucide-react'
import { useState } from 'react'
import type { Settings } from './api.js'
import { Dialog } from './dialog.js'
import { t } from './language.js'
import { LazyDialog, lazyView } from './lazy.js'
import { Menu } from './menu.js'
import type { Place } from './places.js'
import { useRemembered } from './remembered.js'
import { useMedia } from './window.js'

const NameDialog = lazyView(() =>
  import('./dashboard-dialogs.js').then((module) => module.NameDialog),
)
const PlaceDialog = lazyView(() => import('./place-dialog.js').then((module) => module.PlaceDialog))

/** On a phone, how many places are always in reach. They are the first in the side bar's order. */
const PHONE_PLACES = 4

export interface Navigation {
  /** What the side bar has, in order. */
  places: Place[]
  settings: Settings
  /** The id of the place being shown. */
  current: string
}

const noBadge = () => null

function PlaceLink({ place, current }: { place: Place; current: boolean }) {
  // A place always has the same one, so the order of hooks does not change.
  const badge = (place.useBadge ?? noBadge)()
  return (
    <li>
      <a
        href={`#${place.address}`}
        title={place.label}
        className="pds-side-nav-link"
        aria-current={current ? 'page' : undefined}
      >
        <span aria-hidden="true" className="pds-nav-icon">
          {place.icon}
        </span>
        <span className="pds-side-nav-label">{place.label}</span>
        {badge !== null && badge.count > 0 && (
          <>
            {' '}
            <span className="pds-side-nav-count">
              <span aria-hidden="true" className="pds-side-nav-number">
                {badge.count}
              </span>
              <span className="sr-only">{badge.label}</span>
            </span>
          </>
        )}
      </a>
    </li>
  )
}

/** The design system's SideNav. */
export function SideBar({
  places,
  settings,
  current,
  tight,
  onSearch,
}: Navigation & {
  /** Whether the page has panes of its own and needs the room. */
  tight: boolean
  onSearch: () => void
}) {
  const narrow = useMedia('(max-width: 64rem)')
  const crowded = useMedia('(max-width: 100rem)')
  const [folded, setFolded] = useRemembered<boolean | null>('side-bar-folded', null)
  const [tightFolded, setTightFolded] = useRemembered<boolean | null>('side-bar-folded-tight', null)
  const [adding, setAdding] = useState<'dashboard' | 'place' | null>(null)
  const collapsed = tight ? (tightFolded ?? crowded) : (folded ?? narrow)
  const label = t(collapsed ? 'Show the names of pages' : 'Show only icons')
  const close = () => setAdding(null)

  return (
    <nav
      aria-label={t('Main|navigation')}
      className="pds-side-nav deck-side-bar"
      data-collapsed={collapsed || undefined}
    >
      <div className="pds-side-nav-brand">
        <span className="pds-side-nav-label">{settings.name}</span>
        <button
          type="button"
          className="pds-side-nav-button"
          aria-label={label}
          title={label}
          onClick={() => (tight ? setTightFolded : setFolded)(!collapsed)}
        >
          <PanelLeft aria-hidden="true" />
        </button>
      </div>
      <button
        type="button"
        className="pds-side-nav-search"
        aria-label={collapsed ? t('Search or add') : undefined}
        aria-keyshortcuts="Control+K Meta+K"
        title={t('Search (Ctrl+K or ⌘K)')}
        onClick={onSearch}
      >
        <Search aria-hidden="true" />
        <span>{t('Search or add')}</span>
        <kbd aria-hidden="true">{t('Ctrl K')}</kbd>
      </button>
      <div className="pds-side-nav-body">
        <div className="pds-side-nav-section">
          <div className="pds-side-nav-section-header">
            <p className="pds-side-nav-title">{t('Places')}</p>
            {!collapsed && (
              <Menu
                label={t('Add to the side bar')}
                className="pds-side-nav-button"
                items={[
                  { label: t('Add dashboard'), run: () => setAdding('dashboard') },
                  { label: t('Add a place'), run: () => setAdding('place') },
                ]}
              >
                <Plus aria-hidden="true" />
              </Menu>
            )}
          </div>
          <ul aria-label={t('Places')}>
            {places.map((place) => (
              <PlaceLink key={place.id} place={place} current={place.id === current} />
            ))}
          </ul>
        </div>
      </div>
      {adding && (
        <LazyDialog onClose={close}>
          {adding === 'dashboard' ? (
            <NameDialog dashboard={undefined} onClose={close} />
          ) : (
            <PlaceDialog onClose={close} />
          )}
        </LazyDialog>
      )}
    </nav>
  )
}

/** The design system's BottomNav, with everything that does not fit under More. */
export function BottomBar({ places, current }: Navigation) {
  const [open, setOpen] = useState(false)
  const near = places.slice(0, PHONE_PLACES)
  const rest = places.slice(PHONE_PLACES)
  const isCurrent = ({ id }: Place) => id === current
  return (
    <>
      <nav aria-label={t('Main|navigation')} className="pds-bottom-nav">
        {near.map((place) => (
          <a
            key={place.id}
            href={`#${place.address}`}
            className="pds-bottom-nav-item"
            aria-current={isCurrent(place) ? 'page' : undefined}
          >
            <span aria-hidden="true" className="pds-nav-icon">
              {place.icon}
            </span>
            <span className="deck-clip">{place.label}</span>
          </a>
        ))}
        <button
          type="button"
          className="pds-bottom-nav-item"
          aria-haspopup="dialog"
          aria-current={near.some(isCurrent) ? undefined : 'true'}
          onClick={() => setOpen(true)}
        >
          <span aria-hidden="true" className="pds-nav-icon">
            <MenuIcon />
          </span>
          <span className="deck-clip">{t('More')}</span>
        </button>
      </nav>
      {open && (
        <Dialog title={t('More')} size="sheet" onClose={() => setOpen(false)}>
          {(close) => (
            <nav aria-label={t('More')} className="deck-more">
              <ul>
                {rest.map((place) => (
                  <li key={place.id}>
                    <a
                      href={`#${place.address}`}
                      className="deck-nav-link"
                      aria-current={isCurrent(place) ? 'page' : undefined}
                      onClick={close}
                    >
                      <span aria-hidden="true" className="pds-nav-icon">
                        {place.icon}
                      </span>
                      {place.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </Dialog>
      )}
    </>
  )
}
