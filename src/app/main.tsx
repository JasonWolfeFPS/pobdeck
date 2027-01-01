import { Palette as PaletteIcon, Presentation, Trash2, Zap } from 'lucide-react'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react'
import { dashboardAt, displayOf } from '../shared/display.js'
import { ErrorMessage } from './action.js'
import {
  runCommand,
  SignedOutError,
  type DashboardData,
  type Settings,
  type Theme,
  type WaitingComment,
} from './api.js'
import { applyLook, CHOICES, saveAppearance } from './appearance.js'
import { applyLanguage } from './apply-language.js'
import { Boundary } from './boundary.js'
import { isOwn, isQuiet, onAsked } from './changes.js'
import { DisplayControls } from './dashboard-display.js'
import { DashboardPage } from './dashboard-page.js'
import { DeckLoader } from './deck-loader.js'
import { DeckContext } from './deck.js'
import { FIRST, nextRevisions } from './revisions.js'
import { openDisplay } from './display.js'
import { Empty } from './empty.js'
import { fillNewDeck } from './examples.js'
import { t } from './language.js'
import { NameDialog, PlaceDialog } from './lazy-dialogs.js'
import { LazyDialog, lazyScreen, lazyView, loadTheRest } from './lazy.js'
import { moduleTitle, resultTypes, setModulesOff } from './modules.js'
import { mount } from './mount.js'
import { BottomBar, SideBar } from './navigation.js'
import { NewVersion } from './new-version.js'
import { paceAfter, TICK_MS } from './pace.js'
import { PageHeader } from './page-header.js'
import type { Destination, Result } from './palette.js'
import { allPlaces, isOpenable } from './places.js'
import { useHash, useIsPhone, onUse } from './window.js'

const HistoryScreen = lazyScreen(() =>
  import('./history-screen.js').then((module) => module.HistoryScreen),
)
const SettingsScreen = lazyScreen(() =>
  import('./settings-screen.js').then((module) => module.SettingsScreen),
)
const ThemeDialog = lazyView(() => import('./theme-dialog.js').then((module) => module.ThemeDialog))
const AddWidgetDialog = lazyView(() =>
  import('./widget-dialogs.js').then((module) => module.AddWidgetDialog),
)
const Palette = lazyView(() => import('./palette.js').then((module) => module.Palette))

/** Pages that are not a module's. */
const SYSTEM_SCREENS: Record<string, ComponentType<{ path: string }>> = {
  history: HistoryScreen,
  settings: SettingsScreen,
}

const NONE: DashboardData[] = []
const NONE_WAITING: WaitingComment[] = []
const NO_MARKERS: Record<string, string> = {}

interface Overview {
  examples: 'waiting' | 'here' | 'none'
  dashboards: DashboardData[]
  waitingComments: WaitingComment[]
  settings: Settings
  theme: Theme
  activityIds: string[]
  touched: Record<string, string[]>
  markers: Record<string, string>
}

/** In place of the page of a module that is off, for old links and bookmarks. */
function TurnedOff({ name }: { name: string }) {
  return (
    <>
      <PageHeader title={moduleTitle(name)} />
      <Empty title={t('{module} is turned off.', { module: moduleTitle(name) })}>
        {t('What you had there is kept.')}{' '}
        <a href="#/settings/general" className="deck-link">
          {t('Turn it on in Settings')}
        </a>
      </Empty>
    </>
  )
}

function App() {
  const [deck, setDeck] = useState<Overview | null>(null)
  const [revisions, setRevisions] = useState(FIRST)
  const [today, setToday] = useState('')
  const [loadError, setLoadError] = useState<string | null>(null)
  const [signedOut, setSignedOut] = useState(false)
  const [editing, setEditing] = useState(false)
  const [open, setOpen] = useState<'add' | 'dashboard' | 'place' | 'theme' | 'palette' | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [target, setTarget] = useState<string | null>(null)
  const loaderRef = useRef<DeckLoader<Overview> | null>(null)
  if (!loaderRef.current) {
    loaderRef.current = new DeckLoader<Overview>({
      runCommand: (name) => runCommand(name),
      applyLanguage,
      fillNewDeck,
      applyOverview: async (overview) => {
        applyLook({ appearance: overview.settings.appearance, theme: overview.theme })
        await applyLanguage(overview.settings.language)
        setModulesOff(overview.settings.modulesOff)
        setDeck(overview)
      },
      bumpRevision: (touched) => setRevisions((before) => nextRevisions(before, touched)),
      onToday: setToday,
      onSuccess: () => {
        setLoadError(null)
        setSignedOut(false)
      },
      onError: (error) => {
        setSignedOut(error instanceof SignedOutError)
        setLoadError((error as Error).message)
      },
      isOwn,
      isQuiet,
    })
  }
  const loader = loaderRef.current
  const refresh = loader.refresh

  useEffect(() => {
    if (loader.seen === null && !loader.isLoading) void loader.refresh()
    const stopListening = onAsked(() => void loader.refresh())
    const checkIfShown = () => {
      if (!document.hidden && !loader.isLoading) void loader.check()
    }
    const checkIfDue = () => {
      const now = Date.now()
      // Timers are not exact, so one that is due in a moment counts as due.
      const due = loader.askedAt + paceAfter(now - loader.busyAt) - TICK_MS / 2
      if (now >= due) checkIfShown()
    }
    const stopWatching = onUse(loader.markBusy)
    const timer = setInterval(checkIfDue, TICK_MS)
    // An installed app is often opened from the background, so do not wait for the timer.
    document.addEventListener('visibilitychange', checkIfShown)
    return () => {
      stopListening()
      stopWatching()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', checkIfShown)
    }
  }, [loader])

  const saved = deck?.settings ?? null
  const dashboards = deck?.dashboards ?? NONE
  const waitingComments = deck?.waitingComments ?? NONE_WAITING
  const markers = deck?.markers ?? NO_MARKERS
  const context = useMemo(
    () => ({
      revisions,
      markers,
      today,
      refresh,
      settings: saved,
      dashboards,
      waitingComments,
      search: () => setOpen('palette'),
    }),
    [revisions, markers, today, refresh, saved, dashboards, waitingComments],
  )
  const close = () => setOpen(null)
  const targetShown = useCallback(() => setTarget(null), [])

  const loaded = deck !== null
  useEffect(() => (loaded ? loadTheRest() : undefined), [loaded])
  useEffect(() => {
    if (!loaded) return
    const handle = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.ctrlKey || event.metaKey)) return
      if (event.altKey || event.shiftKey) return
      event.preventDefault()
      if (!document.querySelector('dialog[open]')) setOpen('palette')
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [loaded])
  const hash = useHash()
  const phone = useIsPhone()
  const [, placeId, path = ''] = hash.split('/')
  const places = useMemo(() => (deck ? allPlaces(deck.dashboards, deck.settings) : []), [deck])
  const at = places.find(({ id, kind }) => kind !== 'dashboard' && id === placeId)
  // The first dashboard opens with the deck, and in place of anything that is not there. It does
  // not have to be the first place in the side bar.
  const { dashboard, onDisplay } = at
    ? { dashboard: undefined, onDisplay: null }
    : dashboardAt(hash, dashboards)
  const display = onDisplay !== null
  const page = at?.page
  const { fills: canFill } = page?.screen ?? {}
  const fills = typeof canFill === 'function' ? canFill(page!.at, path) : canFill === true

  const current = at?.id ?? dashboard?.id ?? ''
  // Each place starts at its top, unless something further down was asked for.
  const shownAt = display ? displayOf(current) : current
  const arrived = useRef(shownAt)
  useEffect(() => {
    if (arrived.current !== '' && arrived.current !== shownAt && target === null)
      window.scrollTo(0, 0)
    arrived.current = shownAt
  }, [shownAt, target])
  useEffect(() => {
    if (display) setEditing(false)
  }, [display])

  const name = deck?.settings.name
  const title = at?.label ?? dashboard?.name
  useEffect(() => {
    if (name) document.title = title ? `${title} · ${name}` : name
  }, [name, title])

  function openResult(found: Result) {
    if (found.type === 'dashboard') window.location.hash = found.id
    else if (found.type === 'theme') window.location.hash = '/settings/look'
    else if (resultTypes[found.type]?.address) {
      window.location.hash = resultTypes[found.type]!.address!(found.id)
    } else if (found.type === 'widget') {
      const home = deck?.dashboards.find(({ widgets }) => widgets.some(({ id }) => id === found.id))
      if (!home) return
      window.location.hash = home.id
      setTarget(found.id)
    } else setResult(found)
  }

  const goTo = (label: string, address: string, icon: ReactNode): Destination => ({
    label,
    icon,
    id: address,
    kind: 'Page',
    go: () => (window.location.hash = address),
  })
  const action = (label: string, go: () => void, icon: ReactNode = <Zap />): Destination => ({
    icon,
    id: label,
    label,
    kind: 'Action',
    go,
  })
  const destinations = (deck: Overview): Destination[] => [
    // Those left out of the side bar are here too.
    ...places.filter(isOpenable).map(({ label, address, icon }) => goTo(label, address, icon)),
    ...(dashboard && !display
      ? [
          action(t('Add widget'), () => setOpen('add')),
          action(t(editing ? 'Finish editing dashboard' : 'Edit dashboard'), () =>
            setEditing(!editing),
          ),
          action(t('Display mode'), () => openDisplay(`#${dashboard.id}`), <Presentation />),
        ]
      : []),
    action(t('Add dashboard'), () => setOpen('dashboard')),
    action(t('Add a place'), () => setOpen('place')),
    goTo(t('Trash'), '/history/trash', <Trash2 />),
    goTo(t('Theme'), '/settings/look', <PaletteIcon />),
    ...CHOICES.filter(([value]) => value !== deck.settings.appearance).map(([value, label]) =>
      action(t('Appearance: {choice}', { choice: t(label) }), () => {
        saveAppearance(deck.settings, value).then(refresh, (failure: Error) =>
          setLoadError(failure.message),
        )
      }),
    ),
  ]
  const ResultDialog = result && resultTypes[result.type]?.dialog

  const content = useRef<HTMLElement>(null)
  const System = at && SYSTEM_SCREENS[at.id]
  const navigation = deck && {
    places: places.filter((place) => place.shown && isOpenable(place)),
    settings: deck.settings,
    current,
  }

  return (
    <DeckContext value={context}>
      {!display && (
        <button type="button" className="deck-skip" onClick={() => content.current?.focus()}>
          {t('Skip to the page')}
        </button>
      )}
      <div className="deck-shell" data-display={display || undefined}>
        {navigation && !phone && !display && (
          <SideBar {...navigation} tight={fills} onSearch={() => setOpen('palette')} />
        )}
        <main ref={content} tabIndex={-1} className="deck-app" data-fills={fills || undefined}>
          {deck && display && <DisplayControls address={`#${onDisplay}`} always={!dashboard} />}
          <ErrorMessage error={loadError} />
          {signedOut && (
            // An installed app has no reload button, and loading the page is what leads to sign-in.
            <button
              type="button"
              className="pds-button pds-button-primary justify-self-start"
              onClick={() => window.location.reload()}
            >
              {t('Sign in')}
            </button>
          )}
          {at && (
            <Boundary key={at.id}>
              {System ? (
                <System path={path} />
              ) : page && isOpenable(at) ? (
                <page.screen.component path={path} place={page.at} />
              ) : (
                page && <TurnedOff name={page.screen.name} />
              )}
            </Boundary>
          )}
          {deck && dashboard && (
            <DashboardPage
              dashboard={dashboard}
              dashboards={deck.dashboards}
              hasExamples={deck.examples === 'here'}
              editing={editing && !display}
              setEditing={setEditing}
              display={display}
              onAdd={() => setOpen('add')}
              onTheme={() => setOpen('theme')}
              target={target}
              onShown={targetShown}
            />
          )}
          {deck && display && !dashboard && (
            <>
              <h1 className="sr-only">{t('Display mode')}</h1>
              <Empty title={t('This dashboard is not on the deck.')}>
                {t('It may be in the trash, under History.')}
              </Empty>
            </>
          )}
        </main>
        {navigation && phone && !display && <BottomBar {...navigation} />}
      </div>
      <NewVersion />
      {open === 'add' && dashboard && (
        <LazyDialog onClose={close}>
          <AddWidgetDialog dashboard={dashboard} onClose={close} />
        </LazyDialog>
      )}
      {open === 'dashboard' && (
        <LazyDialog onClose={close}>
          <NameDialog dashboard={undefined} onClose={close} />
        </LazyDialog>
      )}
      {open === 'place' && (
        <LazyDialog onClose={close}>
          <PlaceDialog onClose={close} />
        </LazyDialog>
      )}
      {open === 'theme' && deck && (
        <LazyDialog onClose={close}>
          <ThemeDialog settings={deck.settings} onClose={close} />
        </LazyDialog>
      )}
      {open === 'palette' && deck && (
        <LazyDialog onClose={close}>
          <Palette destinations={destinations(deck)} openResult={openResult} onClose={close} />
        </LazyDialog>
      )}
      {ResultDialog && (
        <LazyDialog onClose={() => setResult(null)}>
          <ResultDialog id={result.id} onClose={() => setResult(null)} />
        </LazyDialog>
      )}
    </DeckContext>
  )
}

void mount(<App />)
