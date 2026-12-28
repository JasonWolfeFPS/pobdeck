import { Plug } from 'lucide-react'
import type { ModuleUi } from '../../app/deck.js'
import { lazyScreen, lazyView } from '../../app/lazy.js'
import { useNamedValues } from './data.js'
import { useSky } from './sky.js'
import { Weather } from './weather-widget.js'
import { LiveChart, LiveList, LiveValue, LiveValues } from './widgets.js'

const Connections = lazyScreen(() =>
  import('./connections.js').then((module) => module.Connections),
)
const PlaceInput = lazyView(() => import('./place-input.js').then((module) => module.PlaceInput))

type Editor = keyof (typeof import('./picker.js'))['editors']
const editor = (name: Editor) =>
  lazyView(() => import('./picker.js').then((module) => module.editors[name]))

export default {
  widgets: {
    weather: Weather,
    live_value: LiveValue,
    live_values: LiveValues,
    live_list: LiveList,
    live_chart: LiveChart,
  },
  editors: {
    live_value: editor('live_value'),
    live_list: editor('live_list'),
    live_any: editor('live_any'),
    live_field: editor('live_field'),
    live_label: editor('live_label'),
    weather_place: PlaceInput,
  },
  settings: { name: 'live', title: 'Live data', icon: Plug, component: Connections },
  useNamedValues,
  useSky,
} satisfies ModuleUi
