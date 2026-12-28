import type { ModuleUi } from '../../app/deck.js'
import { editors } from './picker.js'
import { PlaceInput } from './place-input.js'
import { Weather } from './weather-widget.js'
import { LiveChart, LiveList, LiveValue, LiveValues } from './widgets.js'

export default {
  widgets: {
    weather: Weather,
    live_value: LiveValue,
    live_values: LiveValues,
    live_list: LiveList,
    live_chart: LiveChart,
  },
  editors: { ...editors, weather_place: PlaceInput },
} satisfies ModuleUi
