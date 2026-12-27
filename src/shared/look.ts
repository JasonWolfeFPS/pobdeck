/** How a widget looks, apart from its content. */
export const HEIGHTS = ['fit', 'fixed'] as const
export type Height = (typeof HEIGHTS)[number]
/** Widget types that fill their box, so nobody chose for their height to be fixed. A test checks it. */
export const FILL_BOX: ReadonlySet<string> = new Set([
  'chart',
  'embed',
  'html',
  'live_chart',
  'room',
])
export const STYLES = ['card', 'highlight', 'plain'] as const
export type Style = (typeof STYLES)[number]
