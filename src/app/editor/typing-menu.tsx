import { t } from '../language.js'
import type { Editor } from '@tiptap/react'
import { Fragment, useEffect, useId, useRef, useState } from 'react'
import { placeBeside } from '../menu.js'
import type { MenuChoice, MenuListener, OpenMenu } from './slash.js'

/** What typing / or [[ offers. */
export function TypingMenu({
  menu,
  listener,
  editor,
}: {
  menu: OpenMenu
  listener: MenuListener
  editor: Editor
}) {
  const id = useId()
  const list = useRef<HTMLUListElement>(null)
  const [selection, setSelection] = useState({ query: menu.query, index: 0 })
  const { items } = menu
  const index = selection.query === menu.query ? Math.min(selection.index, items.length - 1) : 0
  const setIndex = (next: number) => setSelection({ query: menu.query, index: next })
  const choose = (item: MenuChoice | undefined) => item && menu.command(item)

  useEffect(() => {
    listener.handleKey = (event) => {
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
      if (step) setIndex((index + step + items.length) % items.length)
      else if (event.key === 'PageDown') setIndex(Math.min(items.length - 1, index + 5))
      else if (event.key === 'PageUp') setIndex(Math.max(0, index - 5))
      else if (event.key === 'Enter' || event.key === 'Tab') choose(items[index])
      else return false
      return true
    }
    return () => {
      listener.handleKey = () => false
    }
  })

  // The top layer keeps it from being cut off by the widget or dialog around the editor.
  useEffect(() => {
    const element = list.current!
    if (!element.matches(':popover-open')) element.showPopover()
    const at = menu.clientRect?.()
    if (at) placeBeside(element, at)
  }, [menu])

  // Expose combobox popup semantics on the editor while the suggestion listbox is open.
  useEffect(() => {
    const text = editor.view.dom
    text.setAttribute('role', 'combobox')
    text.removeAttribute('aria-multiline')
    text.setAttribute('aria-haspopup', 'listbox')
    text.setAttribute('aria-expanded', 'true')
    text.setAttribute('aria-autocomplete', 'list')
    text.setAttribute('aria-controls', id)
    return () => {
      text.setAttribute('role', 'textbox')
      text.setAttribute('aria-multiline', 'true')
      text.removeAttribute('aria-haspopup')
      text.removeAttribute('aria-expanded')
      text.removeAttribute('aria-autocomplete')
      text.removeAttribute('aria-controls')
      text.removeAttribute('aria-activedescendant')
    }
  }, [editor, id])

  // The keyboard stays in the text, so this says which choice is current.
  useEffect(() => {
    const text = editor.view.dom
    text.setAttribute('aria-activedescendant', `${id}-${index}`)
    document.getElementById(`${id}-${index}`)?.scrollIntoView({ block: 'nearest' })
  }, [editor, id, index])

  return (
    <ul
      ref={list}
      id={id}
      popover="manual"
      role="listbox"
      tabIndex={0}
      aria-label={t('Add')}
      className="deck-slash"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.preventDefault()
        event.stopPropagation()
        editor.commands.focus()
        editor.view.dom.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
        )
      }}
    >
      {items.map((item, at) => (
        <Fragment key={`${item.group}:${item.label}:${at}`}>
          {item.group && item.group !== items[at - 1]?.group && (
            <li role="presentation" className="deck-menu-group">
              {item.group}
            </li>
          )}
          <li
            id={`${id}-${at}`}
            role="option"
            className="deck-slash-item"
            aria-selected={at === index}
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => choose(item)}
          >
            <item.icon aria-hidden="true" />
            <span>{item.label}</span>
            {item.hint && <span className="pds-hint">{item.hint}</span>}
          </li>
        </Fragment>
      ))}
    </ul>
  )
}
