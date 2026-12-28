import { useId, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react'
import { plural, t } from '../../app/language.js'
import { addDays, daysBetween, startOfWeek } from '../../shared/dates.js'
import { formatDate, isScheduled, levelOf, type Habit } from './habits.js'

const CELL = 12
const STEP = 15
const MARGIN = 3

/** Next focused cell index for arrow and Home/End navigation, or null for unhandled keys. */
export function nextHeatmapIndex(index: number, key: string, last: number): number | null {
  switch (key) {
    case 'ArrowUp':
      return Math.max(0, index - 1)
    case 'ArrowDown':
      return Math.min(last, index + 1)
    case 'ArrowLeft':
      return index >= 7 ? index - 7 : index
    case 'ArrowRight':
      if (index + 7 <= last) return index + 7
      return Math.floor(index / 7) < Math.floor(last / 7) ? last : index
    case 'Home':
      return Math.floor(index / 7) * 7
    case 'End':
      return Math.min(last, Math.floor(index / 7) * 7 + 6)
    default:
      return null
  }
}

function describeDay(date: string, count: number): string {
  return count === 0
    ? t('{date}: not done', { date: formatDate(date) })
    : plural(count, '{date}: {count} time', '{date}: {count} times', {
        date: formatDate(date),
      })
}

/** The days a habit was done, as a grid of weeks. The text below it says the same in numbers. */
export function Heatmap({ habit, today, weeks }: { habit: Habit; today: string; weeks: number }) {
  const from = addDays(startOfWeek(today), -7 * (weeks - 1))
  const counts = new Map(habit.checkIns.map(({ date, count }) => [date, count]))
  const days = Array.from({ length: daysBetween(from, today) + 1 }, (_, day) => addDays(from, day))
  const last = Math.max(0, days.length - 1)
  const done = days.filter((date) => levelOf(habit, counts.get(date) ?? 0) === 2).length
  const summary = plural(
    done,
    'Done on {count} day in the last {weeks} weeks.',
    'Done on {count} days in the last {weeks} weeks.',
    { weeks },
  )

  const patternId = `heatmap-partial-${useId()}`
  const cellRefs = useRef<(SVGRectElement | null)[]>([])
  const [activeIndex, setActiveIndex] = useState(last)
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null)
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null)

  const safeActive = Math.min(activeIndex, last)
  const shownIndex = hoveredIndex ?? focusedIndex
  const shownDate = shownIndex !== null ? days[shownIndex] : undefined
  const readout = shownDate ? describeDay(shownDate, counts.get(shownDate) ?? 0) : ''

  function handleKeyDown(index: number, event: KeyboardEvent<SVGRectElement>) {
    const next = nextHeatmapIndex(index, event.key, last)
    if (next === null) return
    event.preventDefault()
    if (next === index) return
    setActiveIndex(next)
    const target = cellRefs.current[next]
    target?.focus()
    target?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }

  function handleBlur(event: FocusEvent<HTMLDivElement>) {
    if (!event.currentTarget.contains(event.relatedTarget)) setFocusedIndex(null)
  }

  const width = weeks * STEP + MARGIN * 2 - 2
  const height = 7 * STEP + MARGIN * 2 - 2

  return (
    <div className="grid gap-2" data-colour={habit.colour}>
      <div className="deck-heatmap-scroll" role="group" aria-label={summary} onBlur={handleBlur}>
        <svg
          className="deck-heatmap"
          width={width}
          height={height}
          viewBox={`${-MARGIN} ${-MARGIN} ${width} ${height}`}
          onMouseLeave={() => setHoveredIndex(null)}
        >
          <defs>
            <pattern
              id={patternId}
              width={4}
              height={4}
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <rect className="deck-heatmap-pattern-bg" width={4} height={4} />
              <line className="deck-heatmap-pattern-stripe" x1={0} y1={0} x2={0} y2={4} />
            </pattern>
          </defs>
          {days.map((date, index) => {
            const count = counts.get(date) ?? 0
            const level = levelOf(habit, count)
            const label = describeDay(date, count)
            return (
              <rect
                key={date}
                ref={(element) => {
                  cellRefs.current[index] = element
                }}
                x={Math.floor(index / 7) * STEP}
                y={(index % 7) * STEP}
                width={CELL}
                height={CELL}
                rx={3}
                role="img"
                tabIndex={index === safeActive ? 0 : -1}
                aria-label={label}
                fill={level === 1 ? `url(#${patternId})` : undefined}
                data-level={level}
                data-off={!isScheduled(habit, date) || undefined}
                onFocus={() => {
                  setActiveIndex(index)
                  setFocusedIndex(index)
                }}
                onMouseEnter={() => setHoveredIndex(index)}
                onKeyDown={(event) => handleKeyDown(index, event)}
              >
                <title>{label}</title>
              </rect>
            )
          })}
        </svg>
      </div>
      <div className="deck-heatmap-footer">
        <p className="pds-hint">{summary}</p>
        {/* Each day says the same itself, so this is only for the eye. */}
        <p className="pds-hint deck-heatmap-readout" aria-hidden="true">
          {readout}
        </p>
      </div>
    </div>
  )
}
