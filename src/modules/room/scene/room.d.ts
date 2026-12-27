export type TimeOfDay = 'day' | 'evening' | 'night'
export type Doing = 'routine' | 'work' | 'sleep' | 'dance'
export type Saying = 'hello' | 'work' | 'sleep'

export interface Room {
  play(on: boolean): void
  setTime(time: 'clock' | TimeOfDay): void
  ask(doing: Doing): void
  sound(on: boolean): void
  closeUp(on: boolean): void
  /** Returns what is wrong with the file, if anything. */
  wear(file: unknown): string[]
  picture(): HTMLCanvasElement
  dispose(): void
}

/** Where the room is seen from. */
export interface View {
  round: number
  up: number
  near: number
}

export const DEFAULT_CHARACTER: unknown
export function timeOfDay(hours: number): TimeOfDay

/** Throws if the browser cannot show 3D. */
export function makeRoom(
  holder: HTMLElement,
  options: {
    clock: () => { hours: number; minutes: number }
    bubble: HTMLElement
    words: (what: Saying) => string
    drawn?: () => void
    lost: () => void
    view?: View | null
    viewed?: (view: View) => void
    zoom?: boolean
  },
): Room
