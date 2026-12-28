import { Images } from 'lucide-react'
import type { ModuleMeta } from '../../app/deck.js'

export default {
  widgets: ['image', 'image_rotation'],
  screen: {
    name: 'images',
    title: 'Pictures',
    icon: Images,
    load: () => import('./screen.js').then((module) => ({ default: module.ImagesScreen })),
  },
  results: { image: { label: 'Picture', hasDialog: true } },
  editors: ['image'],
  addPicture: async (file) => {
    const { addImage, addressOf } = await import('./images.js')
    return addressOf(await addImage(file))
  },
} satisfies ModuleMeta
