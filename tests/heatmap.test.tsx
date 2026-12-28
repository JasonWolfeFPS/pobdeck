import { createElement, Fragment } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Heatmap, nextHeatmapIndex } from '../src/modules/habits/heatmap.js'
import type { Habit } from '../src/modules/habits/habits.js'
import { contrast } from '../src/shared/theme.js'

const TODAY = '2026-12-23' // Wednesday

function sampleHabit(overrides: Partial<Habit> = {}): Habit {
  return {
    id: 'h1',
    version: 1,
    name: 'Drink water',
    colour: 'teal',
    every: 'day',
    weekdays: ['mon', 'tue', 'wed', 'thu', 'fri'],
    target: 3,
    established: null,
    checkDue: false,
    dueToday: true,
    today: 1,
    progress: 1,
    done: false,
    streak: 0,
    bestStreak: 2,
    checkIns: [
      { date: '2026-12-21', count: 3 }, // Monday: level 2 (done)
      { date: '2026-12-23', count: 1 }, // Wednesday: level 1 (partial)
    ],
    ...overrides,
  }
}

describe('heatmap keyboard navigation', () => {
  // 3 weeks ending on Wednesday => 2 full weeks (14) + 3 days = 17 days (indices 0..16)
  const last = 16

  it('moves by day with ArrowUp and ArrowDown within bounds', () => {
    expect(nextHeatmapIndex(16, 'ArrowUp', last)).toBe(15)
    expect(nextHeatmapIndex(0, 'ArrowUp', last)).toBe(0)
    expect(nextHeatmapIndex(15, 'ArrowDown', last)).toBe(16)
    expect(nextHeatmapIndex(16, 'ArrowDown', last)).toBe(16)
  })

  it('moves by week with ArrowLeft and ArrowRight, clamping to today in the final partial week', () => {
    expect(nextHeatmapIndex(16, 'ArrowLeft', last)).toBe(9)
    expect(nextHeatmapIndex(9, 'ArrowLeft', last)).toBe(2)
    expect(nextHeatmapIndex(2, 'ArrowLeft', last)).toBe(2)

    expect(nextHeatmapIndex(2, 'ArrowRight', last)).toBe(9)
    expect(nextHeatmapIndex(9, 'ArrowRight', last)).toBe(16)
    // Friday of week 1 (index 11) moving right into partial week 2 clamps to last (16)
    expect(nextHeatmapIndex(11, 'ArrowRight', last)).toBe(16)
    // Already in the final week stays put
    expect(nextHeatmapIndex(15, 'ArrowRight', last)).toBe(15)
  })

  it('jumps to week bounds with Home and End', () => {
    expect(nextHeatmapIndex(10, 'Home', last)).toBe(7)
    expect(nextHeatmapIndex(10, 'End', last)).toBe(13)
    expect(nextHeatmapIndex(15, 'Home', last)).toBe(14)
    expect(nextHeatmapIndex(15, 'End', last)).toBe(16)
  })

  it('ignores non-navigation keys', () => {
    expect(nextHeatmapIndex(10, 'Enter', last)).toBeNull()
    expect(nextHeatmapIndex(10, 'Tab', last)).toBeNull()
  })
})

describe('Heatmap accessibility markup', () => {
  it('uses a group wrapper, roving tabindex, per-day labels, and a polite live readout', () => {
    const markup = renderToStaticMarkup(
      createElement(Heatmap, { habit: sampleHabit(), today: TODAY, weeks: 3 }),
    )

    // Scroll wrapper exposes a descriptive group instead of role="img" / tabIndex={0}
    const wrapperMatch = markup.match(/<div class="deck-heatmap-scroll"[^>]*>/)
    expect(wrapperMatch).not.toBeNull()
    expect(wrapperMatch![0]).toContain('role="group"')
    expect(wrapperMatch![0]).toContain('aria-label="Done on 1 day in the last 3 weeks."')
    expect(wrapperMatch![0]).not.toContain('role="img"')
    expect(wrapperMatch![0]).not.toContain('tabindex=')

    // Exactly one cell has tabindex="0" (today), remaining 16 cells have tabindex="-1"
    const rects = [...markup.matchAll(/<rect\b[^>]*data-level="(\d)"[^>]*>/g)]
    expect(rects).toHaveLength(17)
    expect(rects.filter(([tag]) => tag.includes('tabindex="0"'))).toHaveLength(1)
    expect(rects.filter(([tag]) => tag.includes('tabindex="-1"'))).toHaveLength(16)
    expect(rects.at(-1)![0]).toContain('tabindex="0"')

    // Every day cell has an accessible name and role
    for (const [tag] of rects) {
      expect(tag).toContain('role="img"')
      expect(tag).toMatch(/aria-label="[^"]+"/)
    }

    // All four day states are represented, and level 1 references the scoped SVG pattern
    expect(rects.some(([tag]) => tag.includes('data-off="true"'))).toBe(true)
    expect(rects.some(([tag, level]) => level === '0' && !tag.includes('data-off'))).toBe(true)
    expect(rects.some(([, level]) => level === '2')).toBe(true)

    const patternMatch = markup.match(/<pattern id="([^"]+)"/)
    expect(patternMatch).not.toBeNull()
    const levelOne = rects.find(([, level]) => level === '1')
    expect(levelOne).toBeDefined()
    expect(levelOne![0]).toContain(`fill="url(#${patternMatch![1]})"`)

    // Summary sentence and polite live readout are rendered below the grid
    expect(markup).toContain('<p class="pds-hint">Done on 1 day in the last 3 weeks.</p>')
    expect(markup).toContain('aria-live="polite"')
  })

  it('generates unique SVG pattern IDs when multiple heatmaps render together', () => {
    const markup = renderToStaticMarkup(
      createElement(
        Fragment,
        null,
        createElement(Heatmap, { habit: sampleHabit({ id: 'a', colour: 'teal' }), today: TODAY, weeks: 2 }),
        createElement(Heatmap, { habit: sampleHabit({ id: 'b', colour: 'pink' }), today: TODAY, weeks: 2 }),
      ),
    )
    const ids = [...markup.matchAll(/<pattern id="([^"]+)"/g)].map(([, id]) => id)
    expect(ids).toHaveLength(2)
    expect(new Set(ids).size).toBe(2)
  })
})

describe('heatmap non-text contrast', () => {
  it('meets at least 3:1 non-text contrast for --pds-input-border on --pds-surface in light and dark themes', () => {
    // Light theme: --pds-ref-slate-500 (#64748b) on --pds-ref-white (#ffffff)
    expect(contrast('#64748b', '#ffffff')).toBeGreaterThanOrEqual(3)
    // Dark theme: --pds-ref-slate-400 (#94a3b8) on --pds-ref-navy-900 (#0f1b2d)
    expect(contrast('#94a3b8', '#0f1b2d')).toBeGreaterThanOrEqual(3)
  })
})
