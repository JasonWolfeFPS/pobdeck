import {
  Check,
  Monitor,
  Palette,
  Pencil,
  Plus,
  Presentation,
  RectangleHorizontal,
  Smartphone,
  Trash2,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Layout } from '../shared/grid.js'
import type { DashboardData, DashboardInfo } from './api.js'
import { Dashboard } from './dashboard.js'
import { useDeck } from './deck.js'
import { openDisplay } from './display.js'
import { observeEditBarHeight } from './edit-bar-height.js'
import { Empty } from './empty.js'
import { ClearExamplesDialog } from './examples.js'
import { Segments } from './filter-group.js'
import { t, type Message } from './language.js'
import { NameDialog } from './lazy-dialogs.js'
import { LazyDialog, lazyView } from './lazy.js'
import { PageHeader } from './page-header.js'
import { datePart } from './times.js'
import { useIsPhone, useIsWide } from './window.js'

const LAYOUT_CHOICES: { value: Layout; label: Message; icon: LucideIcon }[] = [
  { value: 'phone', label: 'Phone', icon: Smartphone },
  { value: 'desktop', label: 'Desktop', icon: Monitor },
  { value: 'wide', label: 'Wide|layout', icon: RectangleHorizontal },
]

const DeleteDialog = lazyView(() =>
  import('./dashboard-dialogs.js').then((module) => module.DeleteDialog),
)

export function DashboardPage({
  dashboard,
  dashboards,
  hasExamples,
  editing,
  setEditing,
  display,
  onAdd,
  onTheme,
  target,
  onShown,
}: {
  dashboard: DashboardData
  dashboards: DashboardInfo[]
  hasExamples: boolean
  editing: boolean
  setEditing: (editing: boolean) => void
  /** Whether it is alone on the screen. The widgets stay as they are when this changes. */
  display: boolean
  onAdd: () => void
  onTheme: () => void
  /** The id of a widget to bring into view. */
  target: string | null
  onShown: () => void
}) {
  const { today } = useDeck()
  const phone = useIsPhone()
  const wide = useIsWide()
  const centred = dashboard.width === 'centred'
  /** The layout that suits this window. */
  const own: Layout = phone ? 'phone' : wide && !centred ? 'wide' : 'desktop'
  const [previewed, setPreviewed] = useState<Layout | null>(null)
  // A phone has no room to show another. One that is centred never gets wide enough for that layout.
  const canPreview = editing && !phone && !(centred && previewed === 'wide')
  const layout = canPreview ? (previewed ?? own) : own
  useEffect(() => {
    if (!editing) setPreviewed(null)
  }, [editing])
  const [open, setOpen] = useState<'name' | 'delete' | 'examples' | null>(null)
  const close = () => setOpen(null)
  const editBar = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!editing || !editBar.current) return
    return observeEditBarHeight(
      editBar.current,
      document.documentElement.style,
      typeof ResizeObserver !== 'undefined' ? ResizeObserver : undefined,
    )
  }, [editing])

  const displayButton = useRef<HTMLButtonElement>(null)
  const wasDisplay = useRef(display)
  useEffect(() => {
    if (wasDisplay.current === display) return
    wasDisplay.current = display
    // What was pressed is gone, so without this the keyboard would start again from the top.
    if (display) document.querySelector<HTMLElement>('.deck-app')?.focus()
    else displayButton.current?.focus({ preventScroll: true })
  }, [display])

  const editButton = useRef<HTMLButtonElement>(null)
  const wasEditing = useRef(editing)
  useEffect(() => {
    if (wasEditing.current === editing) return
    wasEditing.current = editing
    // Not if it is somewhere, such as in a dialog, because only what was pressed here is gone.
    if (display || (document.activeElement ?? document.body) !== document.body) return
    const next = editing ? editBar.current?.querySelector('h1') : editButton.current
    next?.focus({ preventScroll: true })
  }, [editing, display])

  return (
    <>
      {display ? (
        <h1 className="sr-only">{dashboard.name}</h1>
      ) : editing ? (
        <header ref={editBar} className="deck-edit-bar">
          <h1 tabIndex={-1}>{t('Editing {name}', { name: dashboard.name })}</h1>
          <div className="pds-toolbar">
            <button type="button" className="pds-button pds-button-primary" onClick={onAdd}>
              <Plus aria-hidden="true" />
              {t('Add widget')}
            </button>
            <button
              type="button"
              className="pds-button pds-button-outline"
              onClick={() => setOpen('name')}
            >
              <Pencil aria-hidden="true" />
              {t('Name, icon and width')}
            </button>
            <button type="button" className="pds-button pds-button-outline" onClick={onTheme}>
              <Palette aria-hidden="true" />
              {t('Theme')}
            </button>
            <button type="button" className="pds-button" onClick={() => setOpen('delete')}>
              <Trash2 aria-hidden="true" />
              {t('Delete dashboard')}
            </button>
          </div>
          {!phone && (
            <Segments
              label={t('Layout to arrange')}
              value={layout}
              onValueChange={(chosen) => setPreviewed(chosen === own ? null : chosen)}
              options={LAYOUT_CHOICES.filter(({ value }) => !(centred && value === 'wide')).map(
                ({ value, label, icon: Drawing }) => ({
                  value,
                  label: t(label),
                  icon: <Drawing aria-hidden="true" />,
                }),
              )}
            />
          )}
          <p className="pds-hint">
            {t(
              phone
                ? 'Changes save as you go. Phones have a layout of their own.'
                : layout === 'wide'
                  ? dashboard.wideArranged
                    ? 'For windows of 2,048 pixels or more. It no longer follows the desktop, so what you move here changes only this layout.'
                    : 'For windows of 2,048 pixels or more. It follows the desktop until you move something here.'
                  : 'Drag a widget to move it. Changes save as you go.',
            )}
            {layout === 'wide' &&
              own !== 'wide' &&
              ` ${t('Scroll sideways if it does not all fit.')}`}
          </p>
          <div className="pds-toolbar deck-edit-done">
            <button
              type="button"
              className="pds-button pds-button-outline"
              onClick={() => setEditing(false)}
            >
              <Check aria-hidden="true" />
              {t('Done')}
            </button>
          </div>
        </header>
      ) : (
        <PageHeader
          title={dashboard.name}
          description={today && datePart(today, { weekday: 'long', day: 'numeric', month: 'long' })}
        >
          {/* An empty dashboard has a larger one in the middle. */}
          {dashboard.widgets.length > 0 && (
            <button
              type="button"
              className="pds-button pds-button-outline deck-add"
              title={t('Add widget')}
              onClick={onAdd}
            >
              <Plus aria-hidden="true" />
              <span>{t('Add widget')}</span>
            </button>
          )}
          <button
            ref={editButton}
            type="button"
            className="pds-button pds-button-outline"
            title={t('Edit dashboard')}
            aria-label={t('Edit dashboard')}
            onClick={() => setEditing(true)}
          >
            <Pencil aria-hidden="true" />
            <span className="max-md:sr-only">{t('Edit')}</span>
          </button>
          <button
            ref={displayButton}
            type="button"
            className="pds-button pds-icon-button deck-open-display"
            aria-label={t('Display mode')}
            title={t('Display mode')}
            onClick={() => openDisplay(`#${dashboard.id}`)}
          >
            <Presentation aria-hidden="true" />
          </button>
        </PageHeader>
      )}
      {hasExamples && !display && (
        <div className="deck-examples">
          <p>{t('Your deck has made-up examples, to show what it can do.')}</p>
          <button
            type="button"
            className="pds-button pds-button-outline pds-button-sm"
            onClick={() => setOpen('examples')}
          >
            {t('Clear the examples')}
          </button>
        </div>
      )}
      {dashboard.widgets.length === 0 && (
        <Empty title={t('This dashboard is empty')}>
          {!display &&
            t(
              'Add a widget here, or ask an agent to build one. The address to give an agent is under Settings.',
            )}
        </Empty>
      )}
      {dashboard.widgets.length === 0 && !editing && !display && (
        <button
          type="button"
          className="pds-button pds-button-primary justify-self-center"
          onClick={onAdd}
        >
          <Plus aria-hidden="true" />
          {t('Add widget')}
        </button>
      )}
      <div
        className="deck-canvas"
        data-width={dashboard.width}
        data-preview={layout === own ? undefined : layout}
      >
        <Dashboard
          key={dashboard.id}
          widgets={dashboard.widgets}
          dashboards={dashboards}
          layout={layout}
          editing={editing}
          target={target}
          onShown={onShown}
        />
      </div>
      {open === 'name' && (
        <LazyDialog onClose={close}>
          <NameDialog dashboard={dashboard} onClose={close} />
        </LazyDialog>
      )}
      {open === 'examples' && <ClearExamplesDialog onClose={close} />}
      {open === 'delete' && (
        <LazyDialog onClose={close}>
          <DeleteDialog dashboard={dashboard} isOnly={dashboards.length === 1} onClose={close} />
        </LazyDialog>
      )}
    </>
  )
}
