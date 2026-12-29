import type { ScreenPlace } from '../../app/deck.js'
import { useRemembered } from '../../app/remembered.js'
import type { Mode, SORTS } from './note-list.js'

/** Whether a collection shows cards or a list, and in what order, as chosen in this browser. */
export function useCollectionLook({ id, settings }: Pick<ScreenPlace, 'id' | 'settings'>) {
  // What the place opens as is part of the name, so that changing it counts here again.
  const view: Mode = settings.view ?? 'cards'
  const order: keyof typeof SORTS = settings.sort ?? 'title'
  const [mode, setMode] = useRemembered<Mode>(`${id}-mode-${view}`, view)
  const [sort, setSort] = useRemembered(`${id}-sort-${order}`, order)
  return { mode, setMode, sort, setSort }
}
