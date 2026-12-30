import { t, translateSetting } from './language.js'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Move, Pencil, Trash2 } from 'lucide-react'
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import {
  COLUMNS,
  endLevel,
  fillPage,
  MAX_HEIGHT,
  MIN_SIZE,
  moveTo,
  settle,
  stack,
  UNITS_PER_ROW,
  type Box,
  type Layout,
  type Placed,
} from '../shared/grid.js'
import { FILL_BOX, leastLevel } from '../shared/look.js'
import { ErrorMessage, useAction } from './action.js'
import { runCommand, type DashboardInfo, type Widget, type WidgetType } from './api.js'
import { useDeck } from './deck.js'
import { LazyDialog, lazyView } from './lazy.js'
import { useFoot, useNaturalHeights } from './measure.js'
import { placeBeside } from './menu.js'
import { WidgetContent } from './widget-content.js'

const EditWidgetDialog = lazyView(() =>
  import('./widget-dialogs.js').then((module) => module.EditWidgetDialog),
)

// Pixels from the edge of the window, and pixels a frame.
const SCROLL_EDGE = 56
const SCROLL_STEP = 8
/** The space below a widget, `--pds-space-4`, in layout units. */
const GAP = 4

/** Where a widget has its place in each layout. */
const FIELDS = { desktop: 'position', phone: 'phone', wide: 'wide' } as const

type Mode = 'move' | 'resize'
interface Drag {
  id: string
  kind: Layout
  /** Where the widget would be without the others in the way. */
  target: Box
  layout: Placed[]
  /** Whether the owner has chosen a size for a widget that fitted its content or filled the page. */
  setsHeight: boolean
}
interface Arrange {
  id: string
  mode: Mode
  kind: Layout
  anchor: HTMLElement
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)

function shift(start: Box, mode: Mode, width: number, columns: number, rows: number): Box {
  return mode === 'move'
    ? {
        ...start,
        x: clamp(start.x + columns, 0, width - start.w),
        y: Math.max(start.y + rows, 0),
      }
    : {
        ...start,
        w: clamp(start.w + columns, MIN_SIZE, width - start.x),
        h: clamp(start.h + rows, MIN_SIZE, MAX_HEIGHT),
      }
}

const samePlace = (a: Box, b: Box) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h

/** What to call each widget, for the buttons that arrange it. Many have no title of their own. */
function useNames(editing: boolean) {
  const [types, setTypes] = useState<WidgetType[]>([])
  useEffect(() => {
    if (!editing) return
    let current = true
    runCommand<{ types: WidgetType[] }>('widget_types').then(
      ({ types }) => current && setTypes(types),
      // The words below do until the next time.
      () => {},
    )
    return () => {
      current = false
    }
  }, [editing])
  return ({ title, type }: Widget) => {
    if (title) return title
    const words = type.charAt(0).toUpperCase() + type.slice(1).replaceAll('_', ' ')
    return translateSetting(types.find((known) => known.type === type)?.title ?? words)
  }
}

export function Dashboard({
  widgets: unordered,
  dashboards,
  layout: kind,
  editing,
  target,
  onShown,
}: {
  widgets: Widget[]
  dashboards: DashboardInfo[]
  layout: Layout
  editing: boolean
  /** The id of a widget to bring into view. */
  target: string | null
  onShown: () => void
}) {
  const field = FIELDS[kind]
  const columns = COLUMNS[kind]
  // Reading order, for the keyboard and screen readers. It stays put during a drag.
  const widgets = unordered.toSorted((a, b) => a[field].y - b[field].y || a[field].x - b[field].x)
  const { refresh } = useDeck()
  const nameOf = useNames(editing)
  const { busy, error, run } = useAction()
  const [started, setDrag] = useState<Drag | null>(null)
  // The layout can switch part way through, for example when a phone is turned.
  const drag = started?.kind === kind ? started : null
  const [arranged, setArrange] = useState<Arrange | null>(null)
  const arrange = editing && arranged?.kind === kind ? arranged : null
  const [opened, setOpened] = useState<Widget | null>(null)
  const grid = useRef<HTMLUListElement>(null)

  useEffect(() => {
    if (target === null) return
    const item = grid.current?.querySelector<HTMLElement>(`[data-widget="${CSS.escape(target)}"]`)
    item?.scrollIntoView({ block: 'center' })
    item?.focus({ preventScroll: true })
    onShown()
  }, [target, onShown])

  const heights = useNaturalHeights(grid, `${kind} ${widgets.map(({ id }) => id).join()}`, editing)
  const rowsOf = ({ id }: Widget) => heights[id] && Math.ceil((heights[id] + GAP) / UNITS_PER_ROW)
  /** Its place in rows, for arranging. One that fits its content has the rows that takes. */
  const boxOf = (widget: Widget): Box => {
    const rows = rowsOf(widget)
    if (widget.height !== 'fit' || !rows) return widget[field]
    return { ...widget[field], h: clamp(rows, MIN_SIZE, MAX_HEIGHT) }
  }
  const current: Placed[] = settle(widgets.map((widget) => ({ id: widget.id, ...boxOf(widget) })))
  const layout = drag?.layout ?? current

  /** Scrolling inside a page is awkward on a phone, so a widget does it only if its owner chose to. */
  const growsOnPhone = ({ type, height }: Widget) =>
    kind === 'phone' && height === 'fixed' && FILL_BOX.has(type)
  const foot = useFoot(grid)
  // When not arranging, each widget takes just the space it needs.
  const spans = widgets.map((widget) => {
    const chosen = widget[field].h * UNITS_PER_ROW
    const natural = heights[widget.id]
    if (natural === undefined) return chosen
    if (natural === 0) return 0
    if (widget.height === 'fit') return natural + GAP
    return growsOnPhone(widget) ? Math.max(chosen, natural + GAP) : chosen
  })
  const levelled = endLevel(
    widgets.map((widget, index) => {
      const { x, y, w, h } = current.find(({ id }) => id === widget.id)!
      return {
        x,
        w,
        h: spans[index]!,
        row: y,
        rows: h,
        fits: widget.height === 'fit',
        // On a phone, these can grow instead.
        least:
          kind !== 'phone' && widget.height === 'fixed'
            ? leastLevel(widget.type, widget.settings)
            : undefined,
      }
    }),
  )
  const shown = fillPage(
    widgets.map((widget, index) => ({
      ...widget[field],
      h: levelled[index]!.h,
      fills: widget.height === 'page',
    })),
    columns,
    // The space under a widget is for the next one, so the lowest does without it.
    foot + GAP,
  )
  const tops = stack(shown)
  const end = Math.max(...shown.map(({ h }, index) => tops[index]! + h))
  /** Whether only widgets with no box reach the end. They look cut off if they stop at a margin. */
  const toEdge =
    !editing &&
    widgets.length > 0 &&
    widgets.every(
      ({ height, style }, index) =>
        tops[index]! + shown[index]!.h < end || (height === 'page' && style === 'plain'),
    )

  const preview = (id: string, mode: Mode, target: Box): Drag => {
    const widget = widgets.find((candidate) => candidate.id === id)!
    // One too tall to arrange in full is shown cut off, so resizing it at all chooses what is seen.
    const cutOff = mode === 'resize' && (rowsOf(widget) ?? 0) > MAX_HEIGHT
    const from = boxOf(widget)
    const setsHeight =
      mode === 'resize' &&
      ((widget.height === 'fit' && (cutOff || target.h !== from.h)) ||
        (widget.height === 'page' && !samePlace(target, from)))
    const next = { id, kind, target, setsHeight, layout: moveTo(current, id, target) }
    setDrag(next)
    return next
  }

  function save(final: Drag | null) {
    const changed = final?.layout.some(
      (box) =>
        !samePlace(
          box,
          current.find(({ id }) => id === box.id)!,
        ),
    )
    if (!final || !(changed || final.setsHeight)) return setDrag(null)
    const moved = final.layout.flatMap(({ id, ...position }) => {
      const { version, [field]: saved } = widgets.find((candidate) => candidate.id === id)!
      // A height chosen by hand counts even if it is the one saved from before it fitted its content.
      const sets = id === final.id && final.setsHeight
      if (!sets && samePlace(saved, position)) return []
      return [{ id, version, position, ...(sets && { height: 'fixed' }) }]
    })
    void run(async () => {
      try {
        await runCommand('dashboard_arrange', { layout: kind, widgets: moved })
      } finally {
        await refresh()
        setDrag(null)
      }
    })
  }

  function startDrag(event: ReactPointerEvent, widget: Widget, mode: Mode) {
    if (busy || event.button !== 0 || !grid.current) return
    event.preventDefault()
    // Pressing another handle keeps what was chosen for the first, like pressing anywhere else.
    if (arrange && drag && drag.id !== widget.id) {
      setArrange(null)
      return save(drag)
    }
    const anchor = event.currentTarget as HTMLElement
    const wasOpen = arrange?.id === widget.id && arrange.mode === mode
    anchor.focus()
    const { clientX, clientY, pointerId } = event
    const style = getComputedStyle(grid.current)
    const gap = parseFloat(style.columnGap)
    const column = (grid.current.clientWidth + gap) / columns
    const row = parseFloat(style.gridAutoRows) + gap
    const startScroll = window.scrollY
    let latest: Drag | null = null
    const start = boxOf(widget)
    let pointer = { x: clientX, y: clientY }
    let reached = { across: 0, down: 0 }

    const follow = () => {
      const across = Math.round((pointer.x - clientX) / column)
      const down = Math.round((pointer.y - clientY + window.scrollY - startScroll) / row)
      // A click without moving opens the single-pointer controls instead of resizing or moving.
      if (!latest && !across && !down) return
      // It moves a column or row at a time, so most movements change nothing.
      if (latest && across === reached.across && down === reached.down) return
      reached = { across, down }
      latest = preview(widget.id, mode, shift(start, mode, columns, across, down))
    }
    const controller = new AbortController()
    // If the page got shorter it could scroll by itself, which would count as dragging further.
    const list = grid.current
    list.style.minHeight = `${list.offsetHeight}px`
    controller.signal.addEventListener('abort', () => list.style.removeProperty('min-height'))
    // Scroll while the pointer is held near the top or bottom of the window.
    const scroll = () => {
      if (controller.signal.aborted) return
      const step =
        pointer.y < SCROLL_EDGE ? -1 : pointer.y > window.innerHeight - SCROLL_EDGE ? 1 : 0
      const before = window.scrollY
      if (step && latest) window.scrollBy(0, step * SCROLL_STEP)
      if (window.scrollY !== before) follow()
      requestAnimationFrame(scroll)
    }
    requestAnimationFrame(scroll)
    const listen = (type: string, handle: (event: PointerEvent) => void) =>
      window.addEventListener(type, handle as EventListener, { signal: controller.signal })
    listen('pointermove', (move) => {
      if (move.pointerId !== pointerId) return
      pointer = { x: move.clientX, y: move.clientY }
      follow()
    })
    listen('pointerup', (up) => {
      if (up.pointerId !== pointerId) return
      controller.abort()
      if (latest) {
        setArrange(null)
        save(latest)
      } else if (wasOpen) {
        setArrange(null)
        save(drag)
      } else {
        setArrange({ id: widget.id, mode, kind, anchor })
      }
    })
    const cancel = () => {
      controller.abort()
      setDrag(null)
    }
    listen('pointercancel', cancel)
    window.addEventListener('keydown', (key) => key.key === 'Escape' && cancel(), {
      signal: controller.signal,
    })
  }

  function handleKey(event: KeyboardEvent, widget: Widget, mode: Mode) {
    if (busy) return
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
      event.key
    ]
    if (step) {
      event.preventDefault()
      const from = drag?.id === widget.id ? drag.target : boxOf(widget)
      preview(widget.id, mode, shift(from, mode, columns, step[0]!, step[1]!))
    } else if (event.key === 'Enter' && drag) {
      event.preventDefault()
      save(drag)
    } else if (event.key === 'Escape') {
      setDrag(null)
    }
  }

  const handleProps = (widget: Widget, mode: Mode) => ({
    type: 'button' as const,
    'aria-haspopup': 'dialog' as const,
    'aria-expanded': arrange?.id === widget.id && arrange.mode === mode,
    onPointerDown: (event: ReactPointerEvent) => startDrag(event, widget, mode),
    onKeyDown: (event: KeyboardEvent) => handleKey(event, widget, mode),
    // A press is dealt with above. This is for the keyboard, and for screen readers and voice
    // control, which click without one.
    onClick: (event: MouseEvent<HTMLElement>) => {
      if (busy || event.detail !== 0) return
      setArrange({ id: widget.id, mode, kind, anchor: event.currentTarget })
    },
    onBlur: () => {
      if (drag && !busy && !arrange) save(drag)
    },
  })
  const dragged = drag && layout.find((box) => box.id === drag.id)
  const arrangedWidget = arrange ? (widgets.find(({ id }) => id === arrange.id) ?? null) : null

  return (
    <>
      <ErrorMessage error={error} />
      <p className="sr-only" role="status">
        {dragged &&
          t(
            'Column {column}, row {row}, {width} wide, {height} high. Press Enter to save or Escape to cancel.',
            { column: dragged.x + 1, row: dragged.y + 1, width: dragged.w, height: dragged.h },
          )}
      </p>
      <ul
        ref={grid}
        className="deck-grid"
        data-layout={kind}
        data-editing={editing || undefined}
        data-to-edge={toEdge || undefined}
      >
        {widgets.map((widget, index) => {
          const box = editing
            ? (layout.find((candidate) => candidate.id === widget.id) ?? widget[field])
            : { ...shown[index]!, y: tops[index]! }
          const name = nameOf(widget)
          return (
            <li
              key={widget.id}
              className="deck-widget pds-card"
              data-widget={widget.id}
              // One that fills the page does it by being given that height.
              data-height={widget.height === 'fit' ? 'fit' : 'fixed'}
              data-grows={growsOnPhone(widget) || undefined}
              data-style={widget.style}
              tabIndex={-1}
              hidden={!editing && heights[widget.id] === 0}
              data-dragging={drag?.id === widget.id || undefined}
              style={
                {
                  '--deck-column': `${box.x + 1} / span ${box.w}`,
                  '--deck-place': `${box.y + 1} / span ${box.h}`,
                } as CSSProperties
              }
            >
              {editing && (
                <WidgetTools
                  widget={widget}
                  name={name}
                  moveProps={handleProps(widget, 'move')}
                  onEdit={() => setOpened(widget)}
                />
              )}
              <WidgetContent widget={widget} />
              {editing && (
                <button
                  {...handleProps(widget, 'resize')}
                  className="deck-handle deck-resize"
                  aria-label={t('Resize {name}. Use the arrow keys.', { name })}
                  title={t('Resize')}
                >
                  <svg viewBox="0 0 16 16" aria-hidden="true" className="deck-icon">
                    <path d="M12 5 5 12M12 9.5 9.5 12" />
                  </svg>
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {arrange && arrangedWidget && (
        <ArrangePopover
          key={`${arrange.id}:${arrange.mode}`}
          name={nameOf(arrangedWidget)}
          mode={arrange.mode}
          anchor={arrange.anchor}
          box={drag?.id === arrangedWidget.id ? drag.target : boxOf(arrangedWidget)}
          columns={columns}
          busy={busy}
          onStep={(dx, dy) => {
            if (busy) return
            const from = drag?.id === arrangedWidget.id ? drag.target : boxOf(arrangedWidget)
            const next = shift(from, arrange.mode, columns, dx, dy)
            if (!samePlace(next, from)) preview(arrangedWidget.id, arrange.mode, next)
          }}
          onSave={() => {
            const anchor = arrange.anchor
            setArrange(null)
            save(drag)
            anchor.focus()
          }}
          onLeave={() => {
            setArrange(null)
            save(drag)
          }}
          onCancel={() => {
            const anchor = arrange.anchor
            setArrange(null)
            setDrag(null)
            anchor.focus()
          }}
        />
      )}
      {opened && (
        <LazyDialog onClose={() => setOpened(null)}>
          <EditWidgetDialog
            widget={opened}
            dashboards={dashboards}
            onClose={() => setOpened(null)}
          />
        </LazyDialog>
      )}
    </>
  )
}

function ArrangePopover({
  name,
  mode,
  anchor,
  box,
  columns,
  busy,
  onStep,
  onSave,
  onLeave,
  onCancel,
}: {
  name: string
  mode: Mode
  anchor: HTMLElement
  box: Box
  columns: number
  busy: boolean
  onStep: (columns: number, rows: number) => void
  onSave: () => void
  /** Something else was pressed, which keeps what was chosen. */
  onLeave: () => void
  onCancel: () => void
}) {
  const popover = useRef<HTMLDivElement>(null)
  const closing = useRef(false)

  useEffect(() => {
    const element = popover.current
    if (!element) return
    closing.current = false
    // Open after the triggering pointerup finishes, or popover="auto" light-dismiss closes it immediately.
    const frame = requestAnimationFrame(() => {
      if (!element.isConnected || element.matches(':popover-open')) return
      element.showPopover()
      placeBeside(element, anchor.getBoundingClientRect())
      element.querySelector<HTMLElement>('button')?.focus()
    })
    return () => {
      cancelAnimationFrame(frame)
      closing.current = true
      if (element.matches(':popover-open')) element.hidePopover()
    }
  }, [anchor])

  const canStep = (dx: number, dy: number) =>
    !busy && !samePlace(shift(box, mode, columns, dx, dy), box)

  const steps: { label: string; dx: number; dy: number; icon: typeof ArrowLeft }[] =
    mode === 'move'
      ? [
          { label: t('Move left'), dx: -1, dy: 0, icon: ArrowLeft },
          { label: t('Move right'), dx: 1, dy: 0, icon: ArrowRight },
          { label: t('Move up'), dx: 0, dy: -1, icon: ArrowUp },
          { label: t('Move down'), dx: 0, dy: 1, icon: ArrowDown },
        ]
      : [
          { label: t('Narrower'), dx: -1, dy: 0, icon: ArrowLeft },
          { label: t('Wider'), dx: 1, dy: 0, icon: ArrowRight },
          { label: t('Shorter'), dx: 0, dy: -1, icon: ArrowUp },
          { label: t('Taller'), dx: 0, dy: 1, icon: ArrowDown },
        ]

  return (
    <div
      ref={popover}
      popover="auto"
      role="dialog"
      aria-label={mode === 'move' ? t('Move {name}', { name }) : t('Resize {name}', { name })}
      className="deck-floating deck-arrange"
      onToggle={(event) => {
        if (event.newState === 'closed' && !closing.current) onLeave()
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.preventDefault()
        closing.current = true
        popover.current?.hidePopover()
        onCancel()
      }}
    >
      <div className="deck-arrange-steps">
        {steps.map(({ label, dx, dy, icon: Icon }) => {
          const disabled = !canStep(dx, dy)
          return (
            <button
              key={label}
              type="button"
              className="pds-button pds-button-sm pds-button-outline"
              // Not disabled, so that focus stays when the widget reaches an edge.
              aria-disabled={disabled || undefined}
              onClick={() => !disabled && onStep(dx, dy)}
            >
              <Icon aria-hidden="true" />
              {label}
            </button>
          )
        })}
      </div>
      <div className="deck-arrange-actions">
        <button
          type="button"
          className="pds-button pds-button-sm pds-button-primary"
          disabled={busy}
          onClick={() => {
            closing.current = true
            popover.current?.hidePopover()
            onSave()
          }}
        >
          {t('Save')}
        </button>
        <button
          type="button"
          className="pds-button pds-button-sm pds-button-outline"
          disabled={busy}
          onClick={() => {
            closing.current = true
            popover.current?.hidePopover()
            onCancel()
          }}
        >
          {t('Cancel')}
        </button>
      </div>
    </div>
  )
}

function WidgetTools({
  widget,
  name,
  moveProps,
  onEdit,
}: {
  widget: Widget
  name: string
  moveProps: object
  onEdit: () => void
}) {
  const { refresh } = useDeck()
  const { busy, error, run } = useAction()
  const remove = () =>
    run(async () => {
      await runCommand('widget_delete', { id: widget.id, version: widget.version })
      await refresh()
    })

  return (
    <>
      <div className="deck-widget-tools" role="group" aria-label={t('Change {name}', { name })}>
        <button
          {...moveProps}
          className="deck-handle deck-move"
          aria-label={t('Move {name}. Use the arrow keys.', { name })}
          title={t('Move')}
        >
          <Move aria-hidden="true" className="deck-button-icon" />
        </button>
        <button
          type="button"
          className="deck-handle"
          aria-label={t('Edit {name}', { name })}
          title={t('Edit')}
          onClick={onEdit}
        >
          <Pencil aria-hidden="true" className="deck-button-icon" />
        </button>
        <button
          type="button"
          className="deck-handle"
          aria-label={t('Delete {name}', { name })}
          title={t('Delete')}
          disabled={busy}
          onClick={remove}
        >
          <Trash2 aria-hidden="true" className="deck-button-icon" />
        </button>
      </div>
      <ErrorMessage error={error} />
    </>
  )
}
