import { useState, type SubmitEvent } from 'react'
import { PLACE_ID, type PageName, type PagePlace } from '../shared/pages.js'
import { ErrorMessage, useAction } from './action.js'
import { runCommand, type PlaceType, type Settings } from './api.js'
import { useCommand, useDeck } from './deck.js'
import { Dialog } from './dialog.js'
import { Field } from './fields.js'
import { IconSelect } from './icon-picker.js'
import { t } from './language.js'
import { isModuleOff, moduleTitle } from './modules.js'
import { SettingsFields } from './settings-form.js'

const MAX_NAME = 50

/** Adds a place to the side bar, or changes one. The usual page of a module has only a name and an icon. */
export function PlaceDialog({
  place: opened,
  copy,
  onClose,
}: {
  /** The one to change. Without it, this adds one. */
  place?: PagePlace | undefined
  /** What a new one starts as. */
  copy?: PagePlace | undefined
  onClose: () => void
}) {
  const { settings, refresh } = useDeck()
  // These stay as they were when it opened, so a change made meanwhile is noticed when saving.
  const [place] = useState(opened)
  const [version] = useState(settings?.version ?? 1)
  const from = place ?? copy
  const usual = place !== undefined && !place.id.startsWith(PLACE_ID)
  const [chosen, setChosen] = useState<PageName | null>(from?.page ?? null)
  const [name, setName] = useState(from?.name ?? '')
  const [icon, setIcon] = useState<string | null>(from?.icon ?? null)
  const [values, setValues] = useState<Record<string, unknown>>(from?.settings ?? {})
  const { data, error: loadError } = useCommand<{ places?: PlaceType[] }>('widget_types')
  const types = (data?.places ?? []).filter((type) => !isModuleOff(type.page))
  const page = chosen ?? types[0]?.page
  const schema = usual ? undefined : types.find((type) => type.page === page)?.settings
  const { busy, error, run } = useAction()

  const save = (change: object, close: () => void, done?: (settings: Settings) => void) =>
    run(async () => {
      const result = await runCommand<{ settings: Settings }>('settings_update', {
        version,
        places: [change],
      })
      await refresh()
      done?.(result.settings)
      close()
    })

  function submit(event: SubmitEvent, close: () => void) {
    event.preventDefault()
    const look = { name: name.trim() || null, icon }
    if (place) {
      void save({ id: place.id, ...look, ...(!usual && { settings: values }) }, close)
      return
    }
    const before = new Set(settings?.places.map(({ id }) => id))
    void save({ page, ...look, settings: values }, close, ({ places }) => {
      const added = places.find(({ id }) => !before.has(id))
      if (added) window.location.hash = `/${added.id}`
    })
  }

  return (
    <Dialog title={t(place ? 'Change this place' : 'Add a place')} onClose={onClose}>
      {(close) => (
        <form onSubmit={(event) => submit(event, close)} className="grid gap-4">
          {!place && (
            <Field label={t('Page')}>
              {(id) => (
                <select
                  id={id}
                  className="pds-input"
                  required
                  value={page ?? ''}
                  onChange={(event) => {
                    setChosen(event.target.value as PageName)
                    setValues({})
                  }}
                >
                  {types.map((type) => (
                    <option key={type.page} value={type.page}>
                      {moduleTitle(type.page)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}
          <Field label={t('Name')}>
            {(id) => (
              <input
                id={id}
                className="pds-input"
                required={!usual}
                maxLength={MAX_NAME}
                placeholder={usual ? moduleTitle(place.page) : undefined}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            )}
          </Field>
          <Field label={t('Icon')}>
            {(id) => <IconSelect id={id} value={icon} onChange={setIcon} />}
          </Field>
          {schema && <SettingsFields schema={schema} values={values} onChange={setValues} />}
          <ErrorMessage error={error ?? loadError} />
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              className="pds-button pds-button-primary"
              disabled={busy || (!usual && !schema)}
            >
              {busy ? t('Saving…') : t(place ? 'Save' : 'Add')}
            </button>
            {place && !usual && (
              <button
                type="button"
                className="pds-button"
                disabled={busy}
                onClick={() =>
                  void save({ id: place.id, remove: true }, close, () => {
                    if (window.location.hash.startsWith(`#/${place.id}`)) window.location.hash = ''
                  })
                }
              >
                {t('Remove from the side bar')}
              </button>
            )}
          </div>
          {place && !usual && (
            <p className="pds-hint">{t('What it shows is kept if you remove it.')}</p>
          )}
        </form>
      )}
    </Dialog>
  )
}
