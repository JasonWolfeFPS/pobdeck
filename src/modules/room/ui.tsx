import type { ModuleUi } from '../../app/deck.js'
import { lazyView } from '../../app/lazy.js'
import { RoomWidget } from './room-widget.js'

const CharacterInput = lazyView(() =>
  import('./character-input.js').then((module) => module.CharacterInput),
)
const RoomsInput = lazyView(() => import('./rooms-input.js').then((module) => module.RoomsInput))

export default {
  title: 'Room',
  widgets: { room: RoomWidget },
  editors: { character_file: CharacterInput, rooms_file: RoomsInput },
} satisfies ModuleUi
