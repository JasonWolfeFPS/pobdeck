import { Radar } from 'lucide-react'
import { useCommand, type ModuleMeta } from '../../app/deck.js'
import { plural } from '../../app/language.js'

function useBadge() {
  const { data } = useCommand<{ counts: { needs_you: number } }>('tracker_list', { limit: 1 })
  if (!data) return null
  const count = data.counts.needs_you
  return { count, label: plural(count, '{count} needs you', '{count} need you') }
}

export default {
  widgets: ['tracker_attention', 'tracker_items', 'tracker_filter'],
  more: {
    tracker_items: ({ status }) => (status === 'open' ? '#/tracker' : `#/tracker/${status}`),
  },
  ownTitle: ['tracker_attention', 'tracker_items', 'tracker_filter'],
  screen: {
    name: 'tracker',
    title: 'Tracker',
    icon: Radar,
    load: () => import('./screen.js').then((module) => ({ default: module.TrackerScreen })),
    useBadge,
  },
  results: { 'tracked item': { label: 'Tracked item', hasDialog: true } },
  quickAdd: [
    {
      label: 'Track',
      order: 3,
      maxLength: 100,
      add: async (title) => (await import('./items.js')).saveItem({ title }),
    },
  ],
} satisfies ModuleMeta
