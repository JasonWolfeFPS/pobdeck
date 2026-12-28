import type { ModuleUi } from '../../app/deck.js'
import { CharacterInput } from './character-input.js'
import { RoomWidget } from './room-widget.js'

export default {
  widgets: { room: RoomWidget },
  editors: { character_file: CharacterInput },
} satisfies ModuleUi
