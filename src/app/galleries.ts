import type { GalleryEntry } from './deck.js'

/** Apart from the rest of each module, because only choosing a widget needs it. */
export const gallery: Record<string, GalleryEntry> = Object.assign(
  {},
  ...Object.values(
    import.meta.glob<Record<string, GalleryEntry>>('../modules/*/gallery.tsx', {
      eager: true,
      import: 'gallery',
    }),
  ),
)
