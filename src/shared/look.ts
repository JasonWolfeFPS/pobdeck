/** How a widget looks, apart from its content. One with a `page` height fills the space left on the page. */
export const HEIGHTS = ['fit', 'fixed', 'page'] as const
export type Height = (typeof HEIGHTS)[number]
/** Widget types that fill their box, so nobody chose for their height to be fixed. A test checks it. */
export const FILL_BOX: ReadonlySet<string> = new Set([
  'chart',
  'embed',
  'html',
  'live_chart',
  'room',
])
/** The least height that these need with a title, in layout units. */
const LEAST: Record<string, number> = { chart: 61, embed: 68, live_chart: 68, room: 77 }
/**
 * How short a widget with a chosen height can be made, to end level with one beside it. Undefined
 * for one that has to keep its height: bars are a list, which would be cut off, and custom HTML can
 * be made for exactly the height it was given.
 */
export const leastLevel = (type: string, settings: Record<string, unknown>) =>
  type.endsWith('chart') && settings.kind !== 'line' ? undefined : LEAST[type]
/** How much of a wide window a dashboard uses. */
export const WIDTHS = ['full', 'centred'] as const
export type Width = (typeof WIDTHS)[number]
export const STYLES = ['card', 'highlight', 'plain'] as const
export type Style = (typeof STYLES)[number]
