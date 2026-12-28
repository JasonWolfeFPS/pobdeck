import {
  History,
  LayoutDashboard,
  Palette as PaletteIcon,
  Settings2,
  Trash2,
  Zap,
} from 'lucide-react'
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react'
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
import { DashboardPage } from './dashboard-page.js'
import { DeckLoader } from './deck-loader.js'
import { DeckContext } from './deck.js'
import { Empty } from './empty.js'
import { fillNewDeck } from './examples.js'
import { Icon } from './icons.js'
import { t, type Message } from './language.js'
import { LazyDialog, lazyView } from './lazy.js'
import { isModuleOff, moduleTitle, resultTypes, screens, setModulesOff } from './modules.js'
import { mount } from './mount.js'
import { BottomBar, SideBar } from './navigation.js'
import { NewVersion } from './new-version.js'
import { paceAfter, TICK_MS } from './pace.js'
import { PageHeader } from './page-header.js'
import type { Destination, Result } from './palette.js'
import { useHash, useIsPhone, onUse } from './window.js'

const HistoryScreen = lazyView(() =>
  import('./history-screen.js').then((module) => ({ default: module.HistoryScreen })),
)
const SettingsScreen = lazyView(() =>
  import('./settings-screen.js').then((module) => ({ default: module.SettingsScreen })),
)
const ThemeDialog = lazyView(() =>
  import('./theme-dialog.js').then((module) => ({ default: module.ThemeDialog })),
)
const AddWidgetDialog = lazyView(() =>
  import('./widget-dialogs.js').then((module) => ({ default: module.AddWidgetDialog })),
)
const NameDialog = lazyView(() =>
  import('./dashboard-dialogs.js').then((module) => ({ default: module.NameDialog })),
)
const Palette = lazyView(() =>
  import('./palette.js').then((module) => ({ default: module.Palette })),
)

/** Pages that are not a module's. */
const CORE_SCREENS: {
  name: string
  title: Message
  component: ComponentType<{ path: string }>
  fills?: boolean
}[] = [
  { name: 'history', title: 'History', component: HistoryScreen },
  { name: 'settings', title: 'Settings', component: SettingsScreen },
]
const allScreens = [...screens, ...CORE_SCREENS]

const NONE: DashboardData[] = []
const NONE_WAITING: WaitingComment[] = []

interface Overview {
  examples: 'waiting' | 'here' | 'none'
  dashboards: DashboardData[]
  waitingComments: WaitingComment[]
  settings: Settings
  theme: Theme
  activityIds: string[]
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
  const [revision, setRevision] = useState(0)
  const [today, setToday] = useState('')
  const [loadError, setLoadError] = useState<string | null>(null)
  const [signedOut, setSignedOut] = useState(false)
  const [editing, setEditing] = useState(false)
  const [open, setOpen] = useState<'add' | 'dashboard' | 'theme' | 'palette' | null>(null)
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
      bumpRevision: () => setRevision((value) => value + 1),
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
    if (loader.seen === null && loader.waiting === 0) void loader.refresh()
    const stopListening = onAsked(() => void loader.refresh())
    const checkIfShown = () => {
      if (!document.hidden && loader.waiting === 0) void loader.check()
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
  const context = useMemo(
    () => ({
      revision,
      today,
      refresh,
      settings: saved,
      dashboards,
      waitingComments,
      search: () => setOpen('palette'),
    }),
    [revision, today, refresh, saved, dashboards, waitingComments],
  )
  const close = () => setOpen(null)
  const targetShown = useCallback(() => setTarget(null), [])

  const loaded = deck !== null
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
  const [, screenName, path = ''] = hash.split('/')
  const screen = allScreens.find(({ name }) => name === screenName)
  const Screen = screen?.component
  const dashboard = screen
    ? undefined
    : (deck?.dashboards.find(({ id }) => id === hash) ?? deck?.dashboards[0])

  const current = screen?.name ?? dashboard?.id ?? ''
  // Each place starts at its top, unless something further down was asked for.
  const arrived = useRef(current)
  useEffect(() => {
    if (arrived.current !== '' && arrived.current !== current && target === null)
      window.scrollTo(0, 0)
    arrived.current = current
  }, [current, target])

  const name = deck?.settings.name
  const place = screen ? t(screen.title) : dashboard?.name
  useEffect(() => {
    if (name) document.title = place ? `${place} · ${name}` : name
  }, [name, place])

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

  const page = (label: string, address: string, icon: ReactNode): Destination => ({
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
    ...deck.dashboards.map(({ id, name, icon }) =>
      page(name, id, icon ? <Icon name={icon} /> : <LayoutDashboard />),
    ),
    ...screens
      .filter(({ name }) => !isModuleOff(name))
      .map(({ name, title, icon: Drawing }) => page(t(title), `/${name}`, <Drawing />)),
    ...(dashboard
      ? [
          action(t('Add widget'), () => setOpen('add')),
          action(t(editing ? 'Finish editing dashboard' : 'Edit dashboard'), () =>
            setEditing(!editing),
          ),
        ]
      : []),
    action(t('Add dashboard'), () => setOpen('dashboard')),
    page(t('History'), '/history', <History />),
    page(t('Trash'), '/history/trash', <Trash2 />),
    page(t('Settings'), '/settings', <Settings2 />),
    page(t('Theme'), '/settings/look', <PaletteIcon />),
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
  const navigation = deck && {
    dashboards: deck.dashboards,
    settings: deck.settings,
    current,
  }

  return (
    <DeckContext value={context}>
      <button type="button" className="deck-skip" onClick={() => content.current?.focus()}>
        {t('Skip to the page')}
      </button>
      <div className="deck-shell">
        {navigation && !phone && (
          <SideBar
            {...navigation}
            tight={screen?.fills === true}
            onSearch={() => setOpen('palette')}
          />
        )}
        <main ref={content} tabIndex={-1} className="deck-app" data-fills={screen?.fills}>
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
          {deck && Screen && (
            <Boundary key={screen?.name}>
              {isModuleOff(screen?.name) ? (
                <TurnedOff name={screen!.name} />
              ) : (
                <Suspense fallback={<p className="pds-hint">{t('Loading…')}</p>}>
                  <Screen path={path} />
                </Suspense>
              )}
            </Boundary>
          )}
          {deck && dashboard && (
            <DashboardPage
              dashboard={dashboard}
              dashboards={deck.dashboards}
              hasExamples={deck.examples === 'here'}
              editing={editing}
              setEditing={setEditing}
              onAdd={() => setOpen('add')}
              onTheme={() => setOpen('theme')}
              target={target}
              onShown={targetShown}
            />
          )}
        </main>
        {navigation && phone && <BottomBar {...navigation} />}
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
