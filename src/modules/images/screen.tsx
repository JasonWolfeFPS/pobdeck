import { useState } from 'react'
import { ErrorMessage } from '../../app/action.js'
import type { ScreenPlace } from '../../app/deck.js'
import { Empty } from '../../app/empty.js'
import { t } from '../../app/language.js'
import { PageHeader } from '../../app/page-header.js'
import { ImageDialog } from './image-dialog.js'
import { UploadButton, useImages, type Image } from './images.js'

export function ImagesScreen({ place }: { place: ScreenPlace }) {
  const { data, error } = useImages()
  const [opened, setOpened] = useState<Image | null>(null)
  if (!data) return <ErrorMessage error={error} />
  const { images, total } = data
  return (
    <>
      <PageHeader title={place.name}>
        <UploadButton label={t('Upload a picture')} primary />
      </PageHeader>
      <ErrorMessage error={error} />
      {total === 0 && (
        <Empty title={t('No pictures yet')}>
          {t('Upload one here, or ask an agent to add one. Then show it with a picture widget.')}
        </Empty>
      )}
      <ul className="deck-gallery">
        {images.map((image) => (
          <li key={image.id}>
            <button type="button" className="deck-thumbnail" onClick={() => setOpened(image)}>
              <img src={image.address} alt={image.alt} loading="lazy" />
              <span>{image.name}</span>
            </button>
          </li>
        ))}
      </ul>
      {total > images.length && (
        <p className="pds-hint">
          {t('Showing the newest {shown} of {total}. Search finds the others.', {
            shown: images.length,
            total,
          })}
        </p>
      )}
      {opened && <ImageDialog image={opened} onClose={() => setOpened(null)} />}
    </>
  )
}
