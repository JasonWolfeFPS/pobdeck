import { lazyView } from './lazy.js'

// Each is opened from several places, which share it so that it only has to be fetched once.

export const NameDialog = lazyView(() =>
  import('./dashboard-dialogs.js').then((module) => module.NameDialog),
)
export const PlaceDialog = lazyView(() =>
  import('./place-dialog.js').then((module) => module.PlaceDialog),
)
