import { describe, expect, it } from 'vitest'
import {
  COLUMNS,
  endLevel,
  fillPage,
  findSpace,
  moveTo,
  settle,
  wideLayout,
  type Placed,
} from '../src/shared/grid.js'
import { leastLevel } from '../src/shared/look.js'

const box = (id: string, x: number, y: number, w: number, h: number): Placed => ({ id, x, y, w, h })
const where = (layout: Placed[]) => Object.fromEntries(layout.map(({ id, x, y }) => [id, [x, y]]))

describe('settle', () => {
  it('closes gaps and pushes overlapping widgets down', () => {
    expect(
      where(settle([box('a', 0, 5, 4, 2), box('b', 2, 6, 4, 2), box('c', 8, 9, 4, 2)])),
    ).toEqual({ a: [0, 0], b: [2, 2], c: [8, 0] })
  })

  it('never overlaps, never leaves the grid and does nothing the second time', () => {
    // A fixed sequence, so a failure can be repeated.
    let seed = 7
    const random = (below: number) => (seed = (seed * 16807) % 2147483647) % below
    for (let round = 0; round < 200; round++) {
      const layout = settle(
        Array.from({ length: 12 }, (_, id) => {
          const w = 2 + random(COLUMNS.desktop - 1)
          return box(String(id), random(COLUMNS.desktop - w + 1), random(12), w, 2 + random(4))
        }),
      )
      const cells = layout.flatMap(({ x, y, w, h }) =>
        Array.from({ length: w * h }, (_, i) => `${x + (i % w)},${y + Math.floor(i / w)}`),
      )
      expect(new Set(cells).size).toBe(cells.length)
      expect(settle(layout)).toEqual(layout)
    }
  })
})

it('finds the first gap that is big enough', () => {
  const layout = [box('a', 0, 0, 4, 2), box('b', 6, 0, 6, 2)]
  expect(findSpace(layout, { w: 2, h: 2 }, 12)).toEqual({ x: 4, y: 0, w: 2, h: 2 })
  expect(findSpace(layout, { w: 3, h: 2 }, 12)).toEqual({ x: 0, y: 2, w: 3, h: 2 })
  expect(findSpace([], { w: 6, h: 2 }, 4)).toEqual({ x: 0, y: 0, w: 4, h: 2 })
})

describe('wideLayout', () => {
  const main = { id: 'main', position: { x: 0, y: 0, w: 8, h: 3 } }
  const side = { id: 'side', position: { x: 8, y: 0, w: 4, h: 3 } }

  it('is the desktop layout until it is arranged', () => {
    expect(wideLayout([main, side])).toEqual([box('main', 0, 0, 16, 3), box('side', 16, 0, 8, 3)])
  })

  it('then keeps what was chosen, and gives others the next free space', () => {
    const wide = { x: 0, y: 0, w: 10, h: 3 }
    expect(wideLayout([{ ...main, wide }, side])).toEqual([
      box('main', 0, 0, 10, 3),
      box('side', 10, 0, 8, 3),
    ])
  })
})

describe('moveTo', () => {
  const stack = [box('a', 0, 0, 4, 4), box('b', 0, 4, 4, 2), box('c', 0, 6, 4, 2)]
  const move = (id: string, y: number) => {
    const start = stack.find((item) => item.id === id)!
    return where(moveTo(stack, id, { ...start, y }))
  }

  it('goes above a widget dropped on its top half, and below on its bottom half', () => {
    expect(move('c', 1)).toEqual({ c: [0, 0], a: [0, 2], b: [0, 6] })
    expect(move('c', 3)).toEqual({ a: [0, 0], c: [0, 4], b: [0, 6] })
  })

  it('moves down past the next widget', () => {
    expect(move('a', 1)).toEqual({ b: [0, 0], a: [0, 2], c: [0, 6] })
  })

  it('moves sideways without disturbing the rest', () => {
    const target = { x: 6, y: 4, w: 4, h: 2 }
    expect(where(moveTo(stack, 'b', target))).toEqual({ a: [0, 0], c: [0, 4], b: [6, 0] })
  })
})

describe('fillPage', () => {
  type Item = [x: number, w: number, h: number, fills?: boolean]
  const fill = (foot: number, ...items: Item[]) =>
    fillPage(
      items.map(([x, w, h, fills = false]) => ({ x, w, h, fills })),
      12,
      foot,
    ).map(({ x, w, h }) => [x, w, h])

  it('takes the whole page when alone', () => {
    expect(fill(200, [3, 6, 120, true])).toEqual([[0, 12, 200]])
  })

  it('stops at the widgets beside it, and leaves room for those above and below', () => {
    expect(fill(200, [0, 12, 20], [2, 4, 120, true], [8, 4, 300], [0, 6, 30])).toEqual([
      [0, 12, 20],
      [0, 8, 150],
      [8, 4, 300],
      [0, 6, 30],
    ])
  })

  it('shares the width with another that fills', () => {
    expect(fill(200, [0, 6, 120, true], [6, 6, 120, true])).toEqual([
      [0, 6, 200],
      [6, 6, 200],
    ])
  })

  it('keeps its own height when little is left, and ignores hidden widgets', () => {
    expect(fill(200, [0, 12, 180], [0, 6, 120, true])[1]).toEqual([0, 12, 120])
    expect(fill(200, [0, 6, 120, true], [6, 6, 0])[0]).toEqual([0, 12, 200])
  })
})

describe('endLevel', () => {
  type Item = [x: number, w: number, h: number, row: number, rows: number, least?: number]
  /** The heights. One with a least height is a room or a chart, and the rest fit their content. */
  const heights = (...items: Item[]) =>
    endLevel(
      items.map(([x, w, h, row, rows, least]) => ({
        ...{ x, w, h, row, rows, least },
        fits: least === undefined,
      })),
    ).map(({ h }) => h)

  it('ends level with the tallest widget on the same rows', () => {
    expect(heights([0, 8, 94, 0, 5], [8, 4, 100, 0, 5, 77])).toEqual([94, 94])
    expect(heights([0, 4, 85, 0, 5], [4, 4, 100, 0, 5, 77], [8, 4, 94, 0, 5])).toEqual([85, 94, 94])
  })

  it('does the same further down, once those above are level', () => {
    expect(
      heights([0, 8, 94, 0, 5], [8, 4, 100, 0, 5, 77], [0, 8, 90, 5, 5], [8, 4, 100, 5, 5, 77]),
    ).toEqual([94, 94, 90, 90])
  })

  it('keeps the chosen height beside other rows, and when it needs it', () => {
    expect(heights([0, 8, 74, 0, 4], [8, 4, 100, 0, 5, 77])[1]).toBe(100)
    expect(heights([0, 8, 0, 0, 5], [8, 4, 100, 0, 5, 77])[1]).toBe(100)
    expect(heights([0, 8, 70, 0, 4], [8, 4, 80, 0, 4, 77])[1]).toBe(80)
    // Starts lower on the page, although it is on the same row.
    expect(
      heights([0, 8, 85, 0, 5], [8, 4, 95, 0, 5], [0, 8, 94, 5, 5], [8, 4, 100, 5, 5, 77])[3],
    ).toBe(100)
  })

  it('is only for what can be shorter without being cut off', () => {
    expect(leastLevel('room', {})).toBe(77)
    expect(leastLevel('chart', { kind: 'line' })).toBe(61)
    expect(leastLevel('chart', { kind: 'bar' })).toBeUndefined()
    expect(leastLevel('live_chart', { kind: 'bar' })).toBeUndefined()
    expect(leastLevel('html', {})).toBeUndefined()
    expect(leastLevel('tasks', {})).toBeUndefined()
  })

  it('leaves one alone that is only a guess at its height', () => {
    expect(heights([0, 8, 30, 0, 5], [8, 4, 100, 0, 5, 77])[1]).toBe(100)
  })
})

it('settles far apart widgets as it would one row at a time', () => {
  const overlap = (a: Placed, b: Placed) =>
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  const slowly = (boxes: Placed[]) => {
    const placed: Placed[] = []
    for (const box of boxes.toSorted((a, b) => a.y - b.y || a.x - b.x || (a.id < b.id ? -1 : 1))) {
      const at = { ...box }
      const blocked = () => placed.some((other) => overlap(at, other))
      while (blocked()) at.y++
      while (at.y > 0 && !blocked()) at.y--
      if (blocked()) at.y++
      placed.push(at)
    }
    return placed.sort((a, b) => a.y - b.y || a.x - b.x)
  }
  let seed = 7
  const random = (below: number) => (seed = (seed * 48271) % 2147483647) % below
  for (let round = 0; round < 200; round++) {
    const boxes = Array.from({ length: 12 }, (_, index) => {
      const w = 2 + random(6)
      return { id: `${index}`, x: random(13 - w), y: random(30), w, h: 2 + random(6) }
    })
    expect(settle(boxes)).toEqual(slowly(boxes))
  }
})
