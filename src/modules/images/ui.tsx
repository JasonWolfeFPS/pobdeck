import { t } from '../../app/language.js'
import { Images } from 'lucide-react'
import { useEffect, useState } from 'react'
import { ErrorMessage } from '../../app/action.js'
import type { Widget } from '../../app/api.js'
import { useCommand, useDeck, type ModuleUi } from '../../app/deck.js'
import { lazyScreen, lazyView } from '../../app/lazy.js'
import { LoadRecord } from '../../app/record.js'
import { addImage, addressOf, ImagePicker, useImages, type ImageFields } from './images.js'

const ImagesScreen = lazyScreen(() => import('./screen.js').then((module) => module.ImagesScreen))
const ImageDialog = lazyView(() => import('./image-dialog.js').then((module) => module.ImageDialog))

interface ImageSettings {
  image: string
  caption: string
  fit: 'cover' | 'contain'
}

function ImageWidget({ widget }: { widget: Widget<ImageSettings> }) {
  const { image: id, caption, fit } = widget.settings
  const { data, error, code } = useCommand<{ id: string; data: ImageFields }>('record_read', {
    type: 'image',
    id,
  })
  if (code === 'not_found') {
    return <p className="pds-hint">{t('This picture is no longer on the deck.')}</p>
  }
  // The last picture's description must not be used for a new one.
  if (data?.id !== id) return <ErrorMessage error={error} />
  return (
    <figure className="deck-image">
      <img src={addressOf(id)} alt={data.data.alt} data-fit={fit} loading="lazy" />
      {caption && <figcaption className="pds-hint break-words">{caption}</figcaption>}
    </figure>
  )
}

const LENGTHS = { day: 86_400_000, hour: 3_600_000, minute: 60_000 }

function RotationWidget({
  widget,
}: {
  widget: Widget<{ every: keyof typeof LENGTHS; images: { image: string }[] }>
}) {
  const { every, images: chosen } = widget.settings
  const { data, error } = useImages()
  const { today } = useDeck()
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (every === 'day') return
    const timer = setTimeout(
      () => setNow(Date.now()),
      LENGTHS[every] - (Date.now() % LENGTHS[every]),
    )
    return () => clearTimeout(timer)
  }, [every, now])

  if (!data) return <ErrorMessage error={error} />
  const images =
    chosen.length === 0
      ? data.images
      : chosen.flatMap(({ image }) => data.images.find(({ id }) => id === image) ?? [])
  if (images.length === 0) return <p className="pds-hint">{t('There are no pictures to show.')}</p>
  // The deck's own day, so that it does not change at midnight for someone still up.
  const turn = Math.floor((every === 'day' ? Date.parse(today) : now) / LENGTHS[every])
  const image = images[turn % images.length]!
  return (
    <figure className="deck-image">
      <img key={image.id} src={image.address} alt={image.alt} data-fit="cover" />
    </figure>
  )
}

function ImageResult({ id, onClose }: { id: string; onClose: () => void }) {
  return (
    <LoadRecord<ImageFields> type="image" id={id} onClose={onClose}>
      {(image) => <ImageDialog image={image} onClose={onClose} />}
    </LoadRecord>
  )
}

export default {
  widgets: { image: ImageWidget, image_rotation: RotationWidget },
  screen: { name: 'images', title: 'Pictures', icon: Images, component: ImagesScreen },
  results: { image: { label: 'Picture', dialog: ImageResult } },
  editors: { image: ImagePicker },
  addPicture: async (file) => addressOf(await addImage(file)),
} satisfies ModuleUi
