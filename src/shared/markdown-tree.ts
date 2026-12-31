import type { Root } from 'mdast'
import { fromMarkdown } from 'mdast-util-from-markdown'
import { gfmFromMarkdown } from 'mdast-util-gfm'
import { gfm } from 'micromark-extension-gfm'
import { highlight, highlightFromMarkdown } from './highlight.js'

/**
 * Left out of the language. HTML stays as the text it is. The others are easy to set off by accident
 * in ordinary text: spaces at the start of a line, or a row of dashes under one.
 */
const NEVER = ['htmlFlow', 'htmlText', 'codeIndented', 'setextUnderline']
const BLOCKS = [
  'headingAtx',
  'list',
  'blockQuote',
  'thematicBreak',
  'codeFenced',
  'definition',
  'table',
]
/** Lists or quotes opened inside each other on one line. Thousands take seconds to read. */
const NESTED_ON_LINE = /^(?:[ \t]*(?:>|[-*+][ \t]|\d{1,9}[.)][ \t])){17}/m

/** Lists inside each other, each on a line of its own, move further in every time. */
const FAR_IN = /^(?:\t| {4}| {1,3}\t){20}[ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]/m
/** Marks for bold and so on in one paragraph. Each can be compared with all of the others. */
const MAX_MARKS = 2000

/** True for text that would take seconds to read as Markdown. No real note comes near these. */
export function isTooHard(text: string): boolean {
  if (NESTED_ON_LINE.test(text) || FAR_IN.test(text)) return true
  let marks = 0
  for (const line of text.split('\n')) {
    marks = line.trim() === '' ? 0 : marks + (line.match(/[*_~=]+/g)?.length ?? 0)
    if (marks > MAX_MARKS) return true
  }
  return false
}

/** Formatting inside a line, which makes no difference to where a paragraph or list ends. */
const INSIDE_LINES = [
  'attention',
  'autolink',
  'characterEscape',
  'characterReference',
  'codeText',
  'emailAutolink',
  'gfmFootnoteCall',
  'gfmPotentialFootnoteCall',
  'hardBreakEscape',
  'highlight',
  'labelEnd',
  'labelStartImage',
  'labelStartLink',
  'protocolAutolink',
  'strikethrough',
  'wwwAutolink',
]

// Made once, as making them takes longer than reading a short paragraph.
const SYNTAX = [gfm({ singleTilde: false }), highlight]
const GFM_NODES = gfmFromMarkdown()
const NODES = [...GFM_NODES, highlightFromMarkdown]
/** Without looking through the words for addresses. */
const BLOCK_NODES = GFM_NODES.map((extension) => ({ ...extension, transforms: [] }))

const without = (names: string[]) => [...SYNTAX, { disable: { null: names } }]
const ALL_SYNTAX = without(NEVER)
const LINE_SYNTAX = without([...NEVER, ...BLOCKS])
const BLOCK_SYNTAX = without([...NEVER, ...INSIDE_LINES])

/** Reads the deck's kind of Markdown. `inline` allows only formatting inside a line. */
export const readMarkdown = (text: string, inline = false): Root =>
  fromMarkdown(text, { extensions: inline ? LINE_SYNTAX : ALL_SYNTAX, mdastExtensions: NODES })

/** The paragraphs, headings, lists and so on, where each is. Much quicker, as words stay as they are. */
export const readBlocks = (text: string): Root =>
  fromMarkdown(text, { extensions: BLOCK_SYNTAX, mdastExtensions: BLOCK_NODES })

const startsOf = (markdown: string) =>
  readBlocks(markdown).children.map((node) => node.position!.start.offset!)

/** The text of each paragraph, heading, list and so on. */
export const splitBlocks = (markdown: string): string[] => blockSplitter()(markdown)

/**
 * Splits one text again and again as it changes. It reads only the blocks around what is different
 * from the last time.
 */
export function blockSplitter(): (markdown: string) => string[] {
  let last = ''
  let starts: number[] = []

  function read(next: string): number[] {
    const most = Math.min(last.length, next.length)
    let same = 0
    while (same < most && last[same] === next[same]) same++
    let sameEnd = 0
    while (sameEnd < most - same && last.at(-1 - sameEnd) === next.at(-1 - sameEnd)) sameEnd++

    // The spaces before a block count, and are not in where it starts.
    const lineStarts = starts.map((start) => last.lastIndexOf('\n', start - 1) + 1)
    // The block before can take in the changed one, as a paragraph does with a line put under it.
    const changed = lineStarts.findLastIndex((start) => start <= same)
    // Only after an empty line does a block never depend on the one before.
    const isApart = (start: number) => last.startsWith('\n\n', start - 2)
    const from = Math.max(
      0,
      lineStarts.findLastIndex((start, index) => index < changed && isApart(start)),
    )
    const before = starts.slice(0, from)
    const begin = from === 0 ? 0 : lineStarts[from]!
    const readTo = (end?: number) => startsOf(next.slice(begin, end)).map((start) => start + begin)

    // If a block after the change still starts where it did, so do all those that follow it.
    const moved = next.length - last.length
    const after = lineStarts.findIndex(
      (start) => start - 2 >= last.length - sameEnd && isApart(start),
    )
    if (after >= 0 && after + 1 < starts.length) {
      const found = readTo(lineStarts[after + 1]! + moved)
      const meets = found.indexOf(starts[after]! + moved)
      if (meets >= 0) {
        const rest = starts.slice(after).map((start) => start + moved)
        return [...before, ...found.slice(0, meets), ...rest]
      }
    }
    return [...before, ...readTo()]
  }

  return (markdown) => {
    starts = isTooHard(markdown) ? [] : read(markdown)
    last = markdown
    const texts = starts.length
      ? starts.map((start, index) => markdown.slice(index === 0 ? 0 : start, starts[index + 1]))
      : [markdown]
    return texts.map((text) => text.trim()).filter(Boolean)
  }
}
