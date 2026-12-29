import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { LinkContext } from '../src/app/link-context.js'
import { Markdown } from '../src/app/markdown.js'
import { addressOf, linkWithin } from '../src/modules/notes/notes.js'

const HOME = '#/place-recipes'
const ID = '2f1c0a52-7d3e-4a51-9a53-0c1f6f1a2b3c'
const within = (link: string) => linkWithin(HOME, link)

describe('links in a note that was opened from a collection', () => {
  it('open other notes in the collection', () => {
    expect(within(addressOf(ID))).toBe(`${HOME}/${ID}`)
    expect(within(`${addressOf(ID)}/display`)).toBe(`${HOME}/${ID}/display`)
    expect(within(addressOf('daily-2026-12-29'))).toBe(`${HOME}/daily-2026-12-29`)
  })

  it('go anywhere else as they were written', () => {
    for (const link of [
      '#/notes',
      '#/notes/favourites',
      '#/notes/archive',
      '#/notes/tag:soups',
      '#/notes/share?title=x',
      '#/tasks/some-task',
      '#/place-other/some-note',
      '#home',
      'https://example.com/#/notes/some-note',
    ]) {
      expect(within(link)).toBe(link)
    }
  })

  it('are drawn that way there, and as they were written on every other page', () => {
    const note = <Markdown text={`[Soup](${addressOf(ID)}) and [all](#/notes)`} />
    expect(renderToStaticMarkup(note)).toContain(`href="#/notes/${ID}"`)
    const there = renderToStaticMarkup(<LinkContext value={within}>{note}</LinkContext>)
    expect(there).toContain(`href="${HOME}/${ID}"`)
    expect(there).toContain('href="#/notes"')
  })
})
