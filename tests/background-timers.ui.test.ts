import { act, createElement, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Widget } from '../src/app/api.js'

// Tell React 19 that this environment supports act().
;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true

const runCommandMock = vi.fn()
const makeRoomMock = vi.fn()
const roomPlayMock = vi.fn()
const roomDisposeMock = vi.fn()

vi.mock('../src/app/api.js', () => {
  class CommandFailure extends Error {
    constructor(
      message: string,
      public readonly code: string,
    ) {
      super(message)
    }
  }
  return {
    CommandFailure,
    runCommand: (...args: unknown[]) => runCommandMock(...args),
  }
})

vi.mock('../src/app/icons.js', () => ({
  TONES: { grey: 'grey', blue: 'blue', green: 'green', amber: 'amber', red: 'red' },
  Pill: ({ children }: { children?: ReactNode }) => createElement('span', null, children),
}))

vi.mock('../src/app/page-icon.js', () => ({
  PageIcon: () => null,
}))

vi.mock('../src/app/modules.js', () => ({
  isModuleOff: () => true,
  useSky: () => null,
  dayPages: () => [],
}))

vi.mock('../src/modules/room/muse-room/scene/room.js', () => ({
  makeRoom: (_holder: HTMLElement, hooks: { drawn?: () => void }) => {
    makeRoomMock()
    hooks.drawn?.()
    return {
      wear: () => [],
      setTime: () => {},
      decorate: () => {},
      setOutside: () => {},
      ask: () => {},
      sound: () => {},
      closeUp: () => {},
      play: (on: boolean) => roomPlayMock(on),
      state: () => ({ lamp: false, curtains: false }),
      touch: () => {},
      picture: () => ({ toBlob: () => {} }),
      dispose: () => roomDisposeMock(),
    }
  },
}))

// ---------------------------------------------------------------------------
// Minimal DOM harness for React 19 createRoot + act in Vitest (workerd)
// ---------------------------------------------------------------------------

type Listener = (event: { type: string; target?: unknown }) => void
interface ListenerEntry {
  fn: Listener
  once: boolean
}

class MiniNode {
  nodeType: number
  nodeName: string
  parentNode: MiniNode | null = null
  childNodes: MiniNode[] = []
  ownerDocument: MiniDocument
  namespaceURI = 'http://www.w3.org/1999/xhtml'
  private listeners = new Map<string, ListenerEntry[]>()

  constructor(nodeType: number, nodeName: string, ownerDocument: MiniDocument) {
    this.nodeType = nodeType
    this.nodeName = nodeName
    this.ownerDocument = ownerDocument
  }

  get firstChild(): MiniNode | null {
    return this.childNodes[0] ?? null
  }

  get lastChild(): MiniNode | null {
    return this.childNodes.at(-1) ?? null
  }

  get nextSibling(): MiniNode | null {
    if (!this.parentNode) return null
    const index = this.parentNode.childNodes.indexOf(this)
    return index >= 0 ? (this.parentNode.childNodes[index + 1] ?? null) : null
  }

  get previousSibling(): MiniNode | null {
    if (!this.parentNode) return null
    const index = this.parentNode.childNodes.indexOf(this)
    return index > 0 ? (this.parentNode.childNodes[index - 1] ?? null) : null
  }

  get textContent(): string {
    if (this instanceof MiniText) return this.nodeValue
    return this.childNodes.map((child) => child.textContent).join('')
  }

  set textContent(value: string) {
    if (this instanceof MiniText) {
      this.nodeValue = String(value)
      return
    }
    for (const child of this.childNodes) child.parentNode = null
    this.childNodes = []
    if (value !== '') {
      this.appendChild(this.ownerDocument.createTextNode(String(value)))
    }
  }

  appendChild<T extends MiniNode>(child: T): T {
    if (child.parentNode) child.parentNode.removeChild(child)
    child.parentNode = this
    this.childNodes.push(child)
    return child
  }

  insertBefore<T extends MiniNode>(child: T, before: MiniNode | null): T {
    if (!before) return this.appendChild(child)
    if (child.parentNode) child.parentNode.removeChild(child)
    const index = this.childNodes.indexOf(before)
    if (index === -1) return this.appendChild(child)
    child.parentNode = this
    this.childNodes.splice(index, 0, child)
    return child
  }

  removeChild<T extends MiniNode>(child: T): T {
    const index = this.childNodes.indexOf(child)
    if (index >= 0) {
      this.childNodes.splice(index, 1)
      child.parentNode = null
    }
    return child
  }

  addEventListener(type: string, fn: Listener, options?: boolean | { once?: boolean }) {
    const once = typeof options === 'object' && Boolean(options?.once)
    const list = this.listeners.get(type) ?? []
    if (!list.some((entry) => entry.fn === fn)) {
      list.push({ fn, once })
      this.listeners.set(type, list)
    }
  }

  removeEventListener(type: string, fn: Listener) {
    const list = this.listeners.get(type)
    if (!list) return
    const next = list.filter((entry) => entry.fn !== fn)
    if (next.length === 0) this.listeners.delete(type)
    else this.listeners.set(type, next)
  }

  dispatchEvent(event: { type: string; target?: unknown }): boolean {
    const list = [...(this.listeners.get(event.type) ?? [])]
    for (const entry of list) {
      if (entry.once) this.removeEventListener(event.type, entry.fn)
      entry.fn({ ...event, target: event.target ?? this })
    }
    return true
  }

  listenerCount(type: string): number {
    return this.listeners.get(type)?.length ?? 0
  }
}

class MiniText extends MiniNode {
  nodeValue: string
  constructor(text: string, ownerDocument: MiniDocument) {
    super(3, '#text', ownerDocument)
    this.nodeValue = text
  }
  get data() {
    return this.nodeValue
  }
  set data(value: string) {
    this.nodeValue = value
  }
}

class MiniComment extends MiniNode {
  nodeValue: string
  constructor(text: string, ownerDocument: MiniDocument) {
    super(8, '#comment', ownerDocument)
    this.nodeValue = text
  }
}

class MiniElement extends MiniNode {
  tagName: string
  style: Record<string, string> = {}
  dataset: Record<string, string> = {}
  attributes = new Map<string, string>()
  scrollTop = 0
  offsetHeight = 960
  hidden = false
  tabIndex = -1

  constructor(tag: string, ownerDocument: MiniDocument, namespaceURI?: string) {
    super(1, tag.toUpperCase(), ownerDocument)
    this.tagName = tag.toUpperCase()
    if (namespaceURI) this.namespaceURI = namespaceURI
  }

  get className(): string {
    return this.attributes.get('class') ?? ''
  }

  set className(value: string) {
    this.attributes.set('class', value)
  }

  setAttribute(name: string, value: string) {
    this.attributes.set(name, String(value))
    if (name.startsWith('data-')) {
      const key = name.slice(5).replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase())
      this.dataset[key] = String(value)
    }
  }

  removeAttribute(name: string) {
    this.attributes.delete(name)
    if (name.startsWith('data-')) {
      const key = name.slice(5).replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase())
      delete this.dataset[key]
    }
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null
  }

  hasAttribute(name: string): boolean {
    return this.attributes.has(name)
  }

  closest(selector: string): MiniElement | null {
    const cls = selector.startsWith('.') ? selector.slice(1) : null
    let current: MiniNode | null = this
    while (current) {
      if (current instanceof MiniElement) {
        if (cls && current.className.split(/\s+/).includes(cls)) return current
        if (!cls && current.tagName.toLowerCase() === selector.toLowerCase()) return current
      }
      current = current.parentNode
    }
    return null
  }

  contains(other: MiniNode | null): boolean {
    let current = other
    while (current) {
      if (current === this) return true
      current = current.parentNode
    }
    return false
  }
}

class MiniDocument extends MiniNode {
  hidden = false
  defaultView: unknown
  body: MiniElement
  documentElement: MiniElement
  activeElement: MiniElement | null = null

  constructor() {
    super(9, '#document', null as unknown as MiniDocument)
    this.ownerDocument = this
    this.documentElement = new MiniElement('html', this)
    this.body = new MiniElement('body', this)
    this.documentElement.appendChild(this.body)
    this.appendChild(this.documentElement)
  }

  createElement(tag: string): MiniElement {
    return new MiniElement(tag, this)
  }

  createElementNS(ns: string, tag: string): MiniElement {
    return new MiniElement(tag, this, ns)
  }

  createTextNode(text: string): MiniText {
    return new MiniText(text, this)
  }

  createComment(text: string): MiniComment {
    return new MiniComment(text, this)
  }
}

interface DomEnv {
  doc: MiniDocument
  container: MiniElement
  storage: Map<string, string>
  setHidden: (hidden: boolean) => void
  setMediaMatch: (query: string, matches: boolean) => void
  triggerIntersection: (isIntersecting: boolean) => void
  restore: () => void
}

function installDomEnv(): DomEnv {
  const doc = new MiniDocument()
  const container = doc.createElement('div')
  doc.body.appendChild(container)
  const storage = new Map<string, string>()
  const mediaMatches = new Map<string, boolean>()
  const intersectionCallbacks: Array<(entries: Array<{ isIntersecting: boolean }>) => void> = []

  const localStorageStub = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, String(value)),
    removeItem: (key: string) => void storage.delete(key),
    clear: () => storage.clear(),
  }

  const win = {
    document: doc,
    location: { hash: '' },
    localStorage: localStorageStub,
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true,
    matchMedia: (query: string) => ({
      matches: mediaMatches.get(query) ?? false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
    HTMLIFrameElement: class {},
    HTMLElement: MiniElement,
    Element: MiniElement,
    Node: MiniNode,
    Document: MiniDocument,
    Event: class {
      type: string
      constructor(type: string) {
        this.type = type
      }
    },
  }
  doc.defaultView = win

  class FakeIntersectionObserver {
    private cb: (entries: Array<{ isIntersecting: boolean }>) => void
    constructor(cb: (entries: Array<{ isIntersecting: boolean }>) => void) {
      this.cb = cb
      intersectionCallbacks.push(cb)
    }
    observe() {
      this.cb([{ isIntersecting: true }])
    }
    disconnect() {
      const index = intersectionCallbacks.indexOf(this.cb)
      if (index >= 0) intersectionCallbacks.splice(index, 1)
    }
  }

  class FakeMutationObserver {
    observe() {}
    disconnect() {}
  }

  const globals = globalThis as Record<string, unknown>
  const saved: Record<string, unknown> = {}
  const setGlobal = (key: string, value: unknown) => {
    saved[key] = globals[key]
    globals[key] = value
  }

  setGlobal('window', win)
  setGlobal('document', doc)
  setGlobal('localStorage', localStorageStub)
  setGlobal('HTMLElement', MiniElement)
  setGlobal('Element', MiniElement)
  setGlobal('Node', MiniNode)
  setGlobal('Document', MiniDocument)
  setGlobal('IntersectionObserver', FakeIntersectionObserver)
  setGlobal('MutationObserver', FakeMutationObserver)
  setGlobal('navigator', { language: 'en-GB' })

  return {
    doc,
    container,
    storage,
    setHidden(hidden: boolean) {
      doc.hidden = hidden
      doc.dispatchEvent({ type: 'visibilitychange' })
    },
    setMediaMatch(query: string, matches: boolean) {
      mediaMatches.set(query, matches)
    },
    triggerIntersection(isIntersecting: boolean) {
      for (const cb of [...intersectionCallbacks]) cb([{ isIntersecting }])
    },
    restore() {
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete globals[key]
        else globals[key] = value
      }
    },
  }
}

async function flushMicrotasks(count = 4) {
  for (let i = 0; i < count; i++) await Promise.resolve()
}

function makeWidget<S>(id: string, type: string, title: string, settings: S): Widget<S> {
  return {
    id,
    dashboard: 'home',
    type,
    title,
    position: { column: 0, row: 0, width: 4, height: 2 } as unknown as Widget<S>['position'],
    phone: { column: 0, row: 0, width: 1, height: 2 } as unknown as Widget<S>['phone'],
    height: 'short' as Widget<S>['height'],
    style: 'card' as Widget<S>['style'],
    version: 1,
    settings,
  }
}

const FAKE_TIMERS = {
  now: Date.parse('2026-12-28T10:00:00.000Z'),
  toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] as Array<
    'Date' | 'setInterval' | 'clearInterval' | 'setTimeout' | 'clearTimeout'
  >,
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('background timers, room visibility, and reading listener cleanup', () => {
  let env: DomEnv
  let roots: Root[] = []
  let DeckContext: typeof import('../src/app/deck.js').DeckContext
  let SampleContext: typeof import('../src/app/deck.js').SampleContext
  let RoomWidget: typeof import('../src/modules/room/room-widget.js').RoomWidget
  let calendarUi: typeof import('../src/modules/calendar/ui.js').default
  let Week: typeof import('../src/modules/calendar/week.js').Week
  let useClock: typeof import('../src/modules/calendar/events.js').useClock
  let LiveList: typeof import('../src/modules/live/widgets.js').LiveList
  let LiveValues: typeof import('../src/modules/live/widgets.js').LiveValues
  let useMinute: typeof import('../src/modules/live/data.js').useMinute
  let useReply: typeof import('../src/modules/live/data.js').useReply

  beforeAll(async () => {
    const bootEnv = installDomEnv()
    try {
      const deckMod = await import('../src/app/deck.js')
      DeckContext = deckMod.DeckContext
      SampleContext = deckMod.SampleContext
      await import('../src/modules/room/muse-room/scene/room.js')
      RoomWidget = (await import('../src/modules/room/room-widget.js')).RoomWidget
      calendarUi = (await import('../src/modules/calendar/ui.js')).default
      Week = (await import('../src/modules/calendar/week.js')).Week
      useClock = (await import('../src/modules/calendar/events.js')).useClock
      const liveWidgets = await import('../src/modules/live/widgets.js')
      LiveList = liveWidgets.LiveList
      LiveValues = liveWidgets.LiveValues
      const liveData = await import('../src/modules/live/data.js')
      useMinute = liveData.useMinute
      useReply = liveData.useReply
    } finally {
      bootEnv.restore()
    }
  }, 30_000)

  const mount = async (element: ReactNode): Promise<{ root: Root; host: MiniElement }> => {
    const host = env.doc.createElement('div')
    env.container.appendChild(host)
    const root = createRoot(host as unknown as Element)
    roots.push(root)
    await act(async () => {
      root.render(element)
    })
    await act(async () => {
      await flushMicrotasks(10)
    })
    return { root, host }
  }

  const unmount = async (root: Root) => {
    await act(async () => {
      root.unmount()
      await flushMicrotasks()
    })
    roots = roots.filter((r) => r !== root)
  }

  beforeEach(() => {
    runCommandMock.mockReset()
    makeRoomMock.mockReset()
    roomPlayMock.mockReset()
    roomDisposeMock.mockReset()
    env = installDomEnv()
  })

  afterEach(async () => {
    for (const root of [...roots]) {
      await unmount(root)
    }
    vi.restoreAllMocks()
    vi.useRealTimers()
    env.restore()
  })

  it('pauses RoomWidget when document.hidden becomes true and resumes on tab return', async () => {
    const addSpy = vi.spyOn(env.doc, 'addEventListener')
    const removeSpy = vi.spyOn(env.doc, 'removeEventListener')

    const widget = makeWidget('room-1', 'room', 'Room', {
      character: '',
      time: 'clock' as const,
      doing: 'routine' as const,
      outside: 'spring' as const,
      walls: 'sage' as const,
      rug: 'checks' as const,
      poster: 'moon' as const,
      pet: 'cat' as const,
      tasks: false,
      agent: false,
    })

    const deckValue = {
      revision: 1,
      today: '2026-12-28',
      refresh: async () => {},
      settings: { timeZone: 'UTC' } as never,
      dashboards: [],
      waitingComments: [],
      search: () => {},
    }

    const { root } = await mount(
      createElement(DeckContext.Provider, { value: deckValue }, createElement(RoomWidget, { widget })),
    )

    // Wait for dynamic import('./muse-room/scene/room.js') to resolve inside act()
    await act(async () => {
      await vi.waitFor(() => expect(makeRoomMock).toHaveBeenCalledTimes(1))
    })
    expect(roomPlayMock).toHaveBeenLastCalledWith(true)
    expect(addSpy).toHaveBeenCalledWith('visibilitychange', expect.any(Function))

    // Tab hides -> immediately calls room.play(false)
    await act(async () => {
      env.setHidden(true)
    })
    expect(roomPlayMock).toHaveBeenLastCalledWith(false)

    // Tab returns -> restores room.play(true)
    await act(async () => {
      env.setHidden(false)
    })
    expect(roomPlayMock).toHaveBeenLastCalledWith(true)

    // Unmount removes visibilitychange listener cleanly
    await unmount(root)
    expect(removeSpy).toHaveBeenCalledWith('visibilitychange', expect.any(Function))
    expect(env.doc.listenerCount('visibilitychange')).toBe(0)
  })

  it('keeps RoomWidget paused on tab return when user paused it or prefers reduced motion', async () => {
    env.setMediaMatch('(prefers-reduced-motion: reduce)', true)
    env.storage.set('pobdeck:look:room-paused:room-manual', 'true')
    const baseSettings = {
      character: '',
      time: 'clock' as const,
      doing: 'routine' as const,
      outside: 'spring' as const,
      walls: 'sage' as const,
      rug: 'checks' as const,
      poster: 'moon' as const,
      pet: 'cat' as const,
      tasks: false,
      agent: false,
    }
    const reducedWidget = makeWidget('room-reduced', 'room', 'Room', baseSettings)
    const manualWidget = makeWidget('room-manual', 'room', 'Room Manual', baseSettings)
    const deckValue = {
      revision: 1,
      today: '2026-12-28',
      refresh: async () => {},
      settings: { timeZone: 'UTC' } as never,
      dashboards: [],
      waitingComments: [],
      search: () => {},
    }

    const { root: reducedRoot } = await mount(
      createElement(
        DeckContext.Provider,
        { value: deckValue },
        createElement(RoomWidget, { widget: reducedWidget }),
      ),
    )

    await act(async () => {
      await vi.waitFor(() => expect(makeRoomMock).toHaveBeenCalledTimes(1))
    })
    expect(roomPlayMock).toHaveBeenLastCalledWith(false)
    roomPlayMock.mockClear()

    await act(async () => {
      env.setHidden(true)
    })
    await act(async () => {
      env.setHidden(false)
    })
    expect(roomPlayMock).not.toHaveBeenCalledWith(true)
    await unmount(reducedRoot)

    // Now test user-chosen room-paused preference without reduced motion
    env.setMediaMatch('(prefers-reduced-motion: reduce)', false)
    makeRoomMock.mockClear()
    roomPlayMock.mockClear()
    const { root: manualRoot } = await mount(
      createElement(
        DeckContext.Provider,
        { value: deckValue },
        createElement(RoomWidget, { widget: manualWidget }),
      ),
    )
    await act(async () => {
      await vi.waitFor(() => expect(makeRoomMock).toHaveBeenCalledTimes(1))
    })
    expect(roomPlayMock).toHaveBeenLastCalledWith(false)
    roomPlayMock.mockClear()

    await act(async () => {
      env.setHidden(true)
    })
    await act(async () => {
      env.setHidden(false)
    })
    expect(roomPlayMock).not.toHaveBeenCalledWith(true)
    await unmount(manualRoot)
  })

  it('skips minute clock subscription for calendar_today (days === 1)', async () => {
    vi.useFakeTimers(FAKE_TIMERS)
    const setIntervalSpy = vi.spyOn(globalThis, 'setInterval')
    const addSpy = vi.spyOn(env.doc, 'addEventListener')

    const sampleCalendar = {
      from: '2026-12-28',
      to: '2026-12-28',
      today: '2026-12-28',
      timeZone: 'UTC',
      events: [],
      more: false,
      calendars: [],
    }
    const deckValue = {
      revision: 1,
      today: '2026-12-28',
      refresh: async () => {},
      settings: { timeZone: 'UTC' } as never,
      dashboards: [],
      waitingComments: [],
      search: () => {},
    }

    const { root } = await mount(
      createElement(
        DeckContext.Provider,
        { value: deckValue },
        createElement(
          SampleContext.Provider,
          { value: { calendar_list: () => sampleCalendar } },
          createElement(calendarUi.widgets.calendar_today),
        ),
      ),
    )

    expect(setIntervalSpy).not.toHaveBeenCalled()
    expect(addSpy).not.toHaveBeenCalledWith('visibilitychange', expect.any(Function))
    expect(env.doc.listenerCount('visibilitychange')).toBe(0)

    await unmount(root)
  })

  it('shares a single visibility-aware 60s interval across calendar_next, Hours, LiveValues, and LiveList', async () => {
    vi.useFakeTimers(FAKE_TIMERS)
    const activeIntervals = new Set<ReturnType<typeof setInterval>>()
    let intervalWakeups = 0
    const origSetInterval = globalThis.setInterval
    const origClearInterval = globalThis.clearInterval

    const setIntervalSpy = vi.spyOn(globalThis, 'setInterval').mockImplementation(((
      fn: (...args: unknown[]) => void,
      ms?: number,
      ...args: unknown[]
    ) => {
      const id = origSetInterval(() => {
        intervalWakeups++
        fn(...args)
      }, ms)
      activeIntervals.add(id)
      return id
    }) as typeof setInterval)

    vi.spyOn(globalThis, 'clearInterval').mockImplementation(((id?: ReturnType<typeof setInterval>) => {
      if (id !== undefined) activeIntervals.delete(id)
      return origClearInterval(id)
    }) as typeof clearInterval)

    let latestClock = ''
    let latestMinute = 0
    function ClockProbe() {
      latestClock = useClock('UTC')
      latestMinute = useMinute(true)
      return createElement('span', null, `${latestClock}|${latestMinute}`)
    }

    const agoFormat = {
      as: 'ago' as const,
      currency: 'USD',
      decimals: 'auto' as const,
      unit: '',
      rules: [],
    }
    const numberFormat = {
      as: 'number' as const,
      currency: 'USD',
      decimals: 'auto' as const,
      unit: '',
      rules: [],
    }

    const sampleCalendar = {
      from: '2026-12-28',
      to: '2027-01-03',
      today: '2026-12-28',
      timeZone: 'UTC',
      events: [
        {
          id: 'ev-1',
          version: 1,
          calendar: null,
          colour: 'blue' as const,
          title: 'Standup',
          date: '2026-12-28',
          endDate: '2026-12-28',
          time: '10:02',
          endTime: '10:05',
          place: '',
          note: '',
          repeats: false,
        },
      ],
      more: false,
      calendars: [],
    }

    const sampleLive = () => ({
      updatedA: '2026-12-28T09:58:00.000Z',
      updatedB: '2026-12-28T09:55:00.000Z',
      count: 7,
      rows: [
        { label: 'One', seen: '2026-12-28T09:59:00.000Z' },
        { label: 'Two', seen: '2026-12-28T09:50:00.000Z' },
        { label: 'Three', seen: '2026-12-28T09:40:00.000Z' },
      ],
    })

    const deckValue = {
      revision: 1,
      today: '2026-12-28',
      refresh: async () => {},
      settings: { timeZone: 'UTC' } as never,
      dashboards: [],
      waitingComments: [],
      search: () => {},
    }

    // Desktop width so Week renders Hours
    env.setMediaMatch('not all and (min-width: 48rem)', false)

    const { root } = await mount(
      createElement(
        DeckContext.Provider,
        { value: deckValue },
        createElement(
          SampleContext.Provider,
          { value: { calendar_list: () => sampleCalendar, live_data: sampleLive } },
          createElement(
            'div',
            null,
            createElement(calendarUi.widgets.calendar_next, {
              widget: makeWidget('c1', 'calendar_next', 'Next 1', { days: 7, count: 10 }),
            }),
            createElement(calendarUi.widgets.calendar_next, {
              widget: makeWidget('c2', 'calendar_next', 'Next 2', { days: 7, count: 10 }),
            }),
            createElement(Week, {
              from: '2026-12-28',
              events: sampleCalendar.events,
              timeZone: 'UTC',
              onOpen: () => {},
            }),
            createElement(LiveValues, {
              widget: makeWidget('lv1', 'live_values', 'Live Values', {
                layout: 'rows' as const,
                items: [
                  { ...agoFormat, label: 'A', icon: 'clock', reading: 'r1', value: 'updatedA' },
                  { ...agoFormat, label: 'B', icon: 'clock', reading: 'r1', value: 'updatedB' },
                  { ...numberFormat, label: 'C', icon: 'hash', reading: 'r1', value: 'count' },
                ],
              }),
            }),
            createElement(LiveList, {
              widget: makeWidget('ll1', 'live_list', 'Live List', {
                reading: 'r1',
                list: 'rows',
                layout: 'table' as const,
                fields: [
                  { ...numberFormat, as: 'text' as const, label: 'Name', value: 'label' },
                  { ...agoFormat, label: 'Seen', value: 'seen' },
                ],
                link: '',
                only: [],
                sort: '',
                order: 'up' as const,
                count: 10,
                empty: '',
              }),
            }),
            createElement(ClockProbe),
          ),
        ),
      ),
    )

    // 2x calendar_next + Hours + 2x LiveValues ago + 3x LiveList ago + ClockProbe = 9+ active consumers,
    // yet only 1 shared 60s interval is registered!
    expect(setIntervalSpy).toHaveBeenCalledTimes(1)
    expect(activeIntervals.size).toBe(1)
    expect(latestClock).toBe('2026-12-28T10:00')
    expect(latestMinute).toBe(Date.parse('2026-12-28T10:00:00.000Z'))

    // Hide tab -> active interval drops to 0 and 0 wakeups occur over 5 hidden minutes
    await act(async () => {
      env.setHidden(true)
    })
    expect(activeIntervals.size).toBe(0)

    intervalWakeups = 0
    await act(async () => {
      vi.advanceTimersByTime(5 * 60_000)
    })
    expect(intervalWakeups).toBe(0)
    expect(activeIntervals.size).toBe(0)

    // Return to visible tab -> immediate snapshot update without waiting 60s, and 1 interval resumes
    await act(async () => {
      env.setHidden(false)
    })
    expect(activeIntervals.size).toBe(1)
    expect(latestClock).toBe('2026-12-28T10:05')
    expect(latestMinute).toBe(Date.parse('2026-12-28T10:05:00.000Z'))

    // Unmount all -> interval cleared and visibilitychange listener removed
    await unmount(root)
    expect(activeIntervals.size).toBe(0)
    expect(env.doc.listenerCount('visibilitychange')).toBe(0)
  })

  it('detaches Reading visibilitychange wake listener on last unmount and triggers 0 stray live_data calls', async () => {
    vi.useFakeTimers(FAKE_TIMERS)
    runCommandMock.mockResolvedValue({
      body: JSON.stringify({ temp: 21 }),
      readAt: '2026-12-28T10:00:00.000Z',
      error: null,
      wait: 15,
    })

    const addSpy = vi.spyOn(env.doc, 'addEventListener')
    const removeSpy = vi.spyOn(env.doc, 'removeEventListener')

    function LiveConsumer({ id }: { id: string }) {
      const reply = useReply(id)
      return createElement('span', null, JSON.stringify(reply.data ?? null))
    }

    const deckValue = {
      revision: 1,
      today: '2026-12-28',
      refresh: async () => {},
      settings: { timeZone: 'UTC' } as never,
      dashboards: [],
      waitingComments: [],
      search: () => {},
    }

    const { root } = await mount(
      createElement(
        DeckContext.Provider,
        { value: deckValue },
        createElement(
          'div',
          null,
          createElement(LiveConsumer, { id: 'sensor-a' }),
          createElement(LiveConsumer, { id: 'sensor-b' }),
          createElement(LiveConsumer, { id: 'sensor-c' }),
        ),
      ),
    )

    // Initial load ran once per unique reading
    expect(runCommandMock).toHaveBeenCalledTimes(3)
    expect(runCommandMock).toHaveBeenCalledWith('live_data', {
      reading: 'sensor-a',
      have: null,
      forHtml: false,
    })

    // Hide the tab before the 15s poll timer fires so each Reading arms its visibilitychange #wake listener
    env.doc.hidden = true
    await act(async () => {
      vi.advanceTimersByTime(15_000)
      await flushMicrotasks()
    })

    const wakeAdds = addSpy.mock.calls.filter(([type]) => type === 'visibilitychange')
    expect(wakeAdds).toHaveLength(3)
    expect(env.doc.listenerCount('visibilitychange')).toBe(3)
    expect(runCommandMock).toHaveBeenCalledTimes(3)

    // Unmount all subscribers while wake listeners are pending
    await unmount(root)

    // Every pending #wake listener must be detached on last unsubscribe
    const wakeRemoves = removeSpy.mock.calls.filter(([type]) => type === 'visibilitychange')
    expect(wakeRemoves.length).toBeGreaterThanOrEqual(3)
    expect(env.doc.listenerCount('visibilitychange')).toBe(0)

    // Tab returns to visible -> 0 stray live_data requests
    await act(async () => {
      env.setHidden(false)
      await flushMicrotasks()
    })
    expect(runCommandMock).toHaveBeenCalledTimes(3)
  })
})
