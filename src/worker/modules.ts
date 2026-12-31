import { z } from 'zod'
import type { Command, CommandContext } from './commands/define.js'
import type { Say } from '../shared/examples.js'
import type { Style } from '../shared/look.js'
import type { RecordType } from './commands/store.js'

export interface WidgetType {
  /** Unique across modules. The module's `ui.tsx` has a component with the same name. */
  type: string
  title: string
  /** Tells agents what it shows and when to use it. */
  description: string
  /** Default size in grid cells. */
  size: { w: number; h: number }
  /** True if it fills whatever height it is given, such as a chart, so it cannot fit its content. */
  fills?: true
  /** How it looks unless something else is chosen. */
  style?: Style
  /**
   * Generates the edit form and checks what agents send. Give every field a title, and a default
   * unless it is required.
   */
  settings: z.ZodObject
  /** A short label for the activity log, for widgets without a title. */
  label?(settings: Record<string, unknown>): string
  /** Its settings for agents that read a whole deck, if one of them can be very long. */
  brief?(settings: Record<string, unknown>): Record<string, unknown>
  /**
   * Directions that are too long for the description. Agents get them by asking for this type. A
   * type with several gives each a name, to be asked for as `type:name`, as an agent may not be able
   * to receive all of them at once.
   */
  guide?: (() => string) | Record<string, () => string>
  /**
   * The settings that hold a file. One that is already there is not checked again when something else
   * changes, so that a stricter check in a later version cannot get in the way of that.
   */
  files?: readonly string[]
  /** What could be better about settings that are right, for an agent that cannot see the result. */
  advise?(settings: Record<string, unknown>): string[]
}

/**
 * Lets the module's page be in the side bar more than once, each time showing something else. The
 * component of `screen` in `ui.tsx` is given the settings.
 */
export interface PlaceType {
  /** Tells agents what one can show. */
  description: string
  /** The same as those of a widget. With all of them left out it must still make sense. */
  settings: z.ZodObject
}

export interface Example {
  type: RecordType
  /** Starts with `EXAMPLE`, unless it is something every deck has, which this then changes. */
  id: string
  data: object
}

export interface OverviewContext extends CommandContext {
  /** Today's date for the owner, from the settings already read by `deck_overview`. */
  today: string
}

/** What a folder in `src/modules` provides. See docs/modules.md. */
export interface DeckModule {
  name: string
  title: string
  recordTypes?: RecordType[]
  commands?: Command[]
  widgets?: WidgetType[]
  /** What its page can be set to show, as a place of its own. */
  place?: PlaceType
  /** Runs every ten minutes, with nobody signed in. Keep it short: the free plan allows 10 ms. */
  scheduled?(context: CommandContext): Promise<void>
  /**
   * Something that differs once the module has changed what the page shows without an entry in the
   * activity log. The page asks every few seconds, so read as little as possible.
   */
  changeMarker?(db: D1Database): Promise<string>
  /**
   * Reads one row with a `marker` that its part of the page follows with `useMarker`. It is read
   * together with the deck.
   */
  pageMarker?(db: D1Database): D1PreparedStatement
  /** A small summary for `deck_overview`. */
  overview?(context: OverviewContext): Promise<Record<string, unknown>>
  /** Records that show a new deck off, with the words from `src/shared/examples.ts`. */
  examples?(context: { say: Say; today: string }): Example[]
}

/** Keeps the module's own types while checking them against the contract. */
export function defineModule(module: DeckModule): DeckModule {
  return module
}

export const example = <Data extends object>(
  type: RecordType<Data>,
  id: string,
  data: Data,
): Example => ({ type: anyRecord(type), id, data })

/**
 * A setting called `overflow`, for a list that can be longer than its widget. The page draws the
 * button, and `more` in the module's `ui.tsx` says where it goes.
 */
export const overflow = z
  .enum(['scroll', 'more'])
  .default('scroll')
  .describe('Only matters when the widget has a chosen height. More opens the full page.')
  .meta({ title: 'If it does not all fit', labels: { scroll: 'Scroll', more: 'More button' } })

/** Hides a record type's data type, so that different ones fit in one list. */
export const anyRecord = <Data extends object>(type: RecordType<Data>) =>
  type as unknown as RecordType
