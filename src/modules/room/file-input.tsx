import { useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { ErrorMessage } from '../../app/action.js'
import { t } from '../../app/language.js'

/** What a file turned out to be: the text to keep, or what is wrong with it. */
export type Opened = { value: string } | { problems: string[] }

/** Moves the keyboard to the button that is always there, for when the one in use goes. */
export const toChooser = (id: string) => document.getElementById(id)?.focus()

/** Chooses a file for a setting, which is kept as text. */
export function FileInput({
  id,
  now,
  limit,
  read,
  notOne,
  value,
  onChange,
  usual,
  describedBy,
  children,
}: {
  /** The setting's label has the same id, with `-label` after it. */
  id: string
  /** What there is at the moment, in a few words. */
  now: string
  /** The most letters that are kept. */
  limit: number
  read: (file: unknown) => Promise<Opened>
  /** What to say about a file of another kind. */
  notOne: string
  value: string
  onChange: (value: string) => void
  /** The words for going back to having no file. */
  usual: string
  describedBy?: string | undefined
  children?: ReactNode
}) {
  const file = useRef<HTMLInputElement>(null)
  const [problems, setProblems] = useState<string[]>([])

  async function open(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target
    const [chosen] = input.files ?? []
    if (!chosen) return
    let found: string[] = []
    try {
      // One laid out to be read is longer than what is kept.
      if (chosen.size > limit * 4) throw new Error('Too large')
      const opened = await read(JSON.parse(await chosen.text()))
      if ('value' in opened) onChange(opened.value)
      else found = opened.problems
    } catch {
      found = [notOne]
    }
    setProblems(found)
    input.value = ''
  }

  return (
    <div className="grid justify-items-start gap-2">
      <p>{now}</p>
      <div className="flex flex-wrap gap-2">
        <button
          id={id}
          type="button"
          className="pds-button pds-button-sm"
          // Said with the words on it, so that it can be found by them.
          aria-labelledby={`${id}-label ${id}-words`}
          aria-describedby={describedBy}
          onClick={() => file.current?.click()}
        >
          <span id={`${id}-words`}>{t('Choose a file')}</span>
        </button>
        {children}
        {value !== '' && (
          <button
            type="button"
            className="pds-button pds-button-sm"
            onClick={() => {
              setProblems([])
              toChooser(id)
              onChange('')
            }}
          >
            {usual}
          </button>
        )}
      </div>
      <input ref={file} type="file" accept=".json,application/json" hidden onChange={open} />
      <ErrorMessage error={problems.slice(0, 5).join(' ') || null} />
    </div>
  )
}
