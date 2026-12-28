import type { ModuleUi } from '../../app/deck.js'
import { lazyView } from '../../app/lazy.js'
import { RoomWidget } from './room-widget.js'

const CharacterInput = lazyView(() =>
  import('./character-input.js').then((module) => module.CharacterInput),
)

export default {
  title: 'Room',
  widgets: { room: RoomWidget },
  editors: { character_file: CharacterInput },
} satisfies ModuleUi
