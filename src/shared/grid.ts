/**
 * The dashboard's layout rules. The page and the Worker share them, so an agent reads the same
 * positions that the owner sees. Widgets sit on a grid and float upwards until they meet the one
 * above. Desktops, phones and wide windows each have a layout of their own.
 */
export const LAYOUTS = ['desktop', 'phone', 'wide'] as const
export type Layout = (typeof LAYOUTS)[number]
/** Wide has twice as many as desktop, so that it can start out as the same picture. */
export const COLUMNS = { desktop: 12, phone: 4, wide: 24 } as const
export const MIN_SIZE = 2
export const MAX_HEIGHT = 20

export interface Box {
  x: number
  y: number
  w: number
  h: number
}
export interface Placed extends Box {
  id: string
}

const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

/** Removes overlaps and gaps. When two widgets start on the same row, `first` ones keep it. */
export function settle(boxes: readonly Placed[], first: ReadonlySet<string> = new Set()): Placed[] {
  const rank = (box: Placed) => (first.has(box.id) ? 0 : 1)
  const order = (a: Placed, b: Placed) =>
    a.y - b.y || rank(a) - rank(b) || a.x - b.x || (a.id < b.id ? -1 : 1)
  const placed: Placed[] = []
  for (const { id, x, y, w, h } of [...boxes].sort(order)) {
    const box = { id, x, y, w, h }
    // Down past what it is on top of, then up to the one above. Rows can be far apart, so not by one.
    for (let hit; (hit = placed.filter((other) => overlap(box, other))).length > 0;) {
      box.y = Math.max(...hit.map((other) => other.y + other.h))
    }
    const above = placed.filter(
      (other) => box.x < other.x + other.w && other.x < box.x + box.w && other.y + other.h <= box.y,
    )
    box.y = Math.max(0, ...above.map((other) => other.y + other.h))
    placed.push(box)
  }
  return placed.sort((a, b) => a.y - b.y || a.x - b.x)
}

/** Finds the highest free space, then the one furthest left. */
export function findSpace(
  boxes: readonly Box[],
  size: { w: number; h: number },
  columns: number,
): Box {
  // Wider than the grid would never fit, and the search would never end.
  const w = Math.min(size.w, columns)
  for (let y = 0; ; y++) {
    for (let x = 0; x + w <= columns; x++) {
      const box = { x, y, w, h: size.h }
      if (!boxes.some((other) => overlap(box, other))) return box
    }
  }
}

/**
 * Drops one widget somewhere. Dropped on the top half of another widget it goes above, and on
 * the bottom half it goes below.
 */
export function moveTo(boxes: readonly Placed[], id: string, target: Box): Placed[] {
  const others = settle(boxes.filter((box) => box.id !== id))
  const hit = others.filter((box) => overlap(box, target))
  const below = hit.filter((box) => target.y >= box.y + box.h / 2)
  const y = below.length
    ? Math.max(...below.map((box) => box.y + box.h))
    : Math.min(target.y, ...hit.map((box) => box.y))
  return settle([...others, { ...target, id, y }], new Set([id]))
}

/**
 * The phone layout. Widgets not yet placed on a phone go at the bottom at full width, in their
 * desktop order.
 */
export function phoneLayout(
  widgets: readonly { id: string; position: Box; phone?: Box | undefined }[],
): Placed[] {
  const placed = settle(widgets.flatMap(({ id, phone }) => (phone ? [{ id, ...phone }] : [])))
  const chosen = new Set(placed.map(({ id }) => id))
  let y = Math.max(0, ...placed.map((box) => box.y + box.h))
  for (const { id, h } of settle(widgets.map(({ id, position }) => ({ id, ...position })))) {
    if (chosen.has(id)) continue
    placed.push({ id, x: 0, y, w: COLUMNS.phone, h })
    y += h
  }
  return placed
}

/** Whether a dashboard's wide layout is its own. Until then it follows the desktop. */
export const isWideArranged = (widgets: readonly { wide?: Box | undefined }[]) =>
  widgets.some(({ wide }) => wide !== undefined)

/**
 * The layout of a wide window. It is the desktop one until somebody arranges it. After that,
 * widgets not yet placed there take the next free space, in their desktop order.
 */
export function wideLayout(
  widgets: readonly { id: string; position: Box; wide?: Box | undefined }[],
): Placed[] {
  const times = COLUMNS.wide / COLUMNS.desktop
  const desktop = settle(widgets.map(({ id, position }) => ({ id, ...position }))).map(
    ({ x, w, ...box }) => ({ ...box, x: x * times, w: w * times }),
  )
  const placed = settle(widgets.flatMap(({ id, wide }) => (wide ? [{ id, ...wide }] : [])))
  if (placed.length === 0) return desktop
  const chosen = new Set(placed.map(({ id }) => id))
  for (const { id, w, h } of desktop) {
    if (!chosen.has(id)) placed.push({ id, ...findSpace(placed, { w, h }, COLUMNS.wide) })
  }
  return placed.sort((a, b) => a.y - b.y || a.x - b.x)
}

/** Heights on the page are measured in these, so a widget can be close to the size of its content. */
export const UNITS_PER_ROW = 20

/**
 * Where each widget starts once their real heights are known. Takes them in reading order, and
 * puts each one under those above it.
 */
export function stack(boxes: readonly { x: number; w: number; h: number }[]): number[] {
  const bottoms: number[] = []
  return boxes.map(({ x, w, h }) => {
    let y = 0
    for (let column = x; column < x + w; column++) y = Math.max(y, bottoms[column] ?? 0)
    for (let column = x; column < x + w; column++) bottoms[column] = y + h
    return y
  })
}

/**
 * Widgets that fit their content take less than the rows they are arranged in, so one with a chosen
 * height would stick out below them. This ends some level with the tallest one that starts and ends
 * on the same rows. Takes widgets in reading order, with `h` in layout units and `row` and `rows`
 * as they are arranged. Those with a `least` can be made shorter, but not than that.
 */
export function endLevel<
  Item extends {
    x: number
    w: number
    h: number
    row: number
    rows: number
    fits: boolean
    least?: number | undefined
  },
>(items: readonly Item[]): Item[] {
  const boxes = items.map((item) => ({ ...item }))
  for (const [index, box] of boxes.entries()) {
    if (box.least === undefined) continue
    // Those above can have been made shorter, so where it starts is worked out each time.
    const tops = stack(boxes)
    const beside = boxes.filter(
      (other, at) =>
        other.fits &&
        other.h > 0 &&
        other.row === box.row &&
        other.rows === box.rows &&
        tops[at] === tops[index],
    )
    const tallest = Math.max(0, ...beside.map(({ h }) => h))
    // By a row or more, it is not the rounding that makes them different.
    if (tallest >= box.least && tallest < box.h && box.h - tallest < UNITS_PER_ROW) box.h = tallest
  }
  return boxes
}

/** A widget that would have less room than this to fill keeps its own height, in layout units. */
const LEAST_TO_FILL = 3 * UNITS_PER_ROW
const FAR = 1e6

/**
 * Makes some widgets fill the space left on the page: sideways to the nearest widget beside them,
 * and down to `foot`, less what is below them. Takes widgets in reading order, in layout units.
 */
export function fillPage<Item extends { x: number; w: number; h: number; fills: boolean }>(
  items: readonly Item[],
  columns: number,
  foot: number,
): Item[] {
  const boxes = items.map((item) => ({ ...item }))
  for (const box of boxes) {
    if (!box.fills || box.h === 0) continue
    const tops = stack(boxes)
    const top = tops[boxes.indexOf(box)]!
    const beside = boxes.filter((other, index) => other.h > 0 && tops[index]! + other.h > top)
    const end = box.x + box.w
    const left = Math.max(0, ...beside.map(({ x, w }) => (x + w <= box.x ? x + w : 0)))
    const right = Math.min(columns, ...beside.map(({ x }) => (x >= end ? x : columns)))
    Object.assign(box, { x: left, w: right - left })

    const own = box.h
    box.h = FAR
    const below = stack(boxes).map((y, index) => (y >= FAR ? y + boxes[index]!.h - top - FAR : 0))
    const room = foot - top - Math.max(0, ...below)
    box.h = room >= LEAST_TO_FILL ? room : own
  }
  return boxes
}
