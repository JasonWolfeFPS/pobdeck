import { CalendarDays } from 'lucide-react'
import type { ModuleMeta } from '../../app/deck.js'

export default {
  widgets: ['calendar_today', 'calendar_next', 'calendar_month'],
  screen: {
    name: 'calendar',
    title: 'Calendar',
    icon: CalendarDays,
    load: () => import('./screen.js').then((module) => ({ default: module.CalendarScreen })),
  },
  results: { event: { label: 'Event', hasDialog: true } },
} satisfies ModuleMeta
