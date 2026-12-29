import { X } from 'lucide-react'
import { useEffect, useSyncExternalStore } from 'react'
import { displayOf, isDisplay } from '../shared/display.js'
import { t } from './language.js'

const leaveFullScreen = () => {
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
}
const leaveIfClosed = () => {
  if (!isDisplay(window.location.hash)) leaveFullScreen()
}
const fillScreen = () => {
  // An iPhone has no such thing, and it is only an extra. Display mode may have been closed again
  // before the browser is ready.
  document.documentElement
    .requestFullscreen?.()
    .then(leaveIfClosed)
    .catch(() => {})
}

/** Opens something to be seen from across a room, with the whole screen where the browser allows it. */
export function openDisplay(address: string) {
  fillScreen()
  window.location.hash = displayOf(address)
}

function onFullScreenChange(notify: () => void) {
  document.addEventListener('fullscreenchange', notify)
  return () => document.removeEventListener('fullscreenchange', notify)
}
/**
 * Whether the page has the whole screen, and what changes that. Null if the browser cannot. It takes
 * a press, so an address opened or loaded again is in display mode without the whole screen.
 */
export function useFullScreen() {
  const on = useSyncExternalStore(onFullScreenChange, () => document.fullscreenElement !== null)
  return document.fullscreenEnabled ? { on, toggle: on ? leaveFullScreen : fillScreen } : null
}

/** For as long as something is on display: Escape goes to `address`, and the screen stays on. */
export function useDisplay(address: string) {
  useStayAwake()
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      // It closes what is open first.
      if (document.querySelector('dialog[open], :popover-open')) return
      window.location.hash = address
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [address])
  useEffect(() => leaveIfClosed, [])
}

export const CloseDisplay = ({ address }: { address: string }) => (
  <a
    href={address}
    className="pds-button pds-icon-button"
    aria-label={t('Close display mode')}
    title={t('Close display mode')}
  >
    <X aria-hidden="true" />
  </a>
)

/** Keeps the screen from going dark. The browser lets go whenever the page is hidden. */
function useStayAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null
    let here = true
    const hold = async () => {
      if (document.hidden) return
      try {
        const held = await navigator.wakeLock?.request('screen')
        if (here) lock = held ?? null
        else await held?.release()
      } catch {
        // Refused, such as when the battery is low. What is shown is still there to read.
      }
    }
    void hold()
    document.addEventListener('visibilitychange', hold)
    return () => {
      here = false
      document.removeEventListener('visibilitychange', hold)
      void lock?.release()
    }
  }, [])
}
