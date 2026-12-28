import type { AlignType, Paragraph } from 'mdast'
import type { CompileContext, Extension as FromMarkdown, Handle } from 'mdast-util-from-markdown'
import { gfmAutolinkLiteralFromMarkdown } from 'mdast-util-gfm-autolink-literal'
import { gfmFootnoteFromMarkdown } from 'mdast-util-gfm-footnote'
import { gfmStrikethroughFromMarkdown } from 'mdast-util-gfm-strikethrough'
import type { Token } from 'micromark-util-types'

/**
 * Read-only GFM table handler for `mdast-util-from-markdown`.
 * Kept separate from `mdast-util-gfm-table` so write-only `markdown-table` and
 * `mdast-util-to-markdown` stay exclusively inside the lazy rich-text editor chunk.
 */
function gfmTableFromMarkdown(): FromMarkdown {
  const enterTable: Handle = function (this: CompileContext, token: Token) {
    const align = (token as Token & { _align?: ('left' | 'right' | 'center' | 'none')[] })._align
    this.enter(
      {
        type: 'table',
        align: (align ?? []).map((direction): AlignType => (direction === 'none' ? null : direction)),
        children: [],
      },
      token,
    )
    this.data.inTable = true
  }

  const exitTable: Handle = function (this: CompileContext, token: Token) {
    this.exit(token)
    this.data.inTable = undefined
  }

  const enterRow: Handle = function (this: CompileContext, token: Token) {
    this.enter({ type: 'tableRow', children: [] }, token)
  }

  const enterCell: Handle = function (this: CompileContext, token: Token) {
    this.enter({ type: 'tableCell', children: [] }, token)
  }

  const exit: Handle = function (this: CompileContext, token: Token) {
    this.exit(token)
  }

  const exitCodeText: Handle = function (this: CompileContext, token: Token) {
    let value = this.resume()
    if (this.data.inTable) {
      // Pipes work, backslashes do not (but cannot escape pipes).
      value = value.replace(/\\([\\|])/g, (whole, char: string) => (char === '|' ? char : whole))
    }
    const node = this.stack[this.stack.length - 1]
    if (node?.type === 'inlineCode') node.value = value
    this.exit(token)
  }

  return {
    enter: {
      table: enterTable,
      tableData: enterCell,
      tableHeader: enterCell,
      tableRow: enterRow,
    },
    exit: {
      codeText: exitCodeText,
      table: exitTable,
      tableData: exit,
      tableHeader: exit,
      tableRow: exit,
    },
  }
}

/**
 * Read-only GFM task list item handler for `mdast-util-from-markdown`.
 * Kept separate from `mdast-util-gfm-task-list-item` so write-only `mdast-util-to-markdown`
 * stays exclusively inside the lazy rich-text editor chunk.
 */
function gfmTaskListItemFromMarkdown(): FromMarkdown {
  const exitCheck: Handle = function (this: CompileContext, token: Token) {
    const node = this.stack[this.stack.length - 2]
    if (node?.type === 'listItem') {
      node.checked = (token.type as string) === 'taskListCheckValueChecked'
    }
  }

  const exitParagraphWithTaskListItem: Handle = function (this: CompileContext, token: Token) {
    const parent = this.stack[this.stack.length - 2]
    if (parent?.type === 'listItem' && typeof parent.checked === 'boolean') {
      const node = this.stack[this.stack.length - 1]
      if (node?.type === 'paragraph') {
        const head = node.children[0]
        if (head?.type === 'text') {
          let firstParagraph: Paragraph | undefined
          for (const sibling of parent.children) {
            if (sibling.type === 'paragraph') {
              firstParagraph = sibling
              break
            }
          }
          if (firstParagraph === node) {
            head.value = head.value.slice(1)
            if (head.value.length === 0) {
              node.children.shift()
            } else if (
              node.position &&
              head.position &&
              typeof head.position.start.offset === 'number'
            ) {
              head.position.start.column++
              head.position.start.offset++
              node.position.start = { ...head.position.start }
            }
          }
        }
      }
    }
    this.exit(token)
  }

  return {
    exit: {
      taskListCheckValueChecked: exitCheck,
      taskListCheckValueUnchecked: exitCheck,
      paragraph: exitParagraphWithTaskListItem,
    },
  }
}

/** Read-only GFM extensions for `mdast-util-from-markdown`, without any serializer dependencies. */
export function gfmFromMarkdown(): FromMarkdown[] {
  return [
    gfmAutolinkLiteralFromMarkdown(),
    gfmFootnoteFromMarkdown(),
    gfmStrikethroughFromMarkdown(),
    gfmTableFromMarkdown(),
    gfmTaskListItemFromMarkdown(),
  ]
}
