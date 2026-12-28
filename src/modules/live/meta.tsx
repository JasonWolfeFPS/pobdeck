import { Plug } from 'lucide-react'
import type { ModuleMeta } from '../../app/deck.js'
import { useNamedValues } from './data.js'
import { useSky } from './sky.js'

export default {
  widgets: ['weather', 'live_value', 'live_values', 'live_list', 'live_chart'],
  editors: ['live_value', 'live_list', 'live_any', 'live_field', 'live_label', 'weather_place'],
  settings: {
    name: 'live',
    title: 'Live data',
    icon: Plug,
    load: () => import('./connections.js').then((module) => ({ default: module.Connections })),
  },
  useNamedValues,
  useSky,
} satisfies ModuleMeta
