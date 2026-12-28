import type { GalleryEntry } from './deck.js'

/** Widget gallery entries, loaded only when the owner opens Add or Edit widget. */
export const gallery: Record<string, GalleryEntry> = Object.assign(
  {},
  ...Object.values(
    import.meta.glob<Record<string, GalleryEntry>>('../modules/*/gallery.tsx', {
      eager: true,
      import: 'gallery',
    }),
  ),
)
