import { Flame } from 'lucide-react'
import type { ModuleMeta } from '../../app/deck.js'

export default {
  widgets: ['habits_today', 'habit_streak', 'habit_heatmap'],
  more: { habits_today: () => '#/habits' },
  screen: {
    name: 'habits',
    title: 'Habits',
    icon: Flame,
    load: () => import('./screen.js').then((module) => ({ default: module.HabitsScreen })),
  },
  results: { habit: { label: 'Habit', hasDialog: true } },
} satisfies ModuleMeta
