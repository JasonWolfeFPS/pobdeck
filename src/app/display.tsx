import { X } from 'lucide-react'
import { useEffect } from 'react'
import { t } from './language.js'

const DISPLAY = '/display'
/** The same thing alone on the screen, given its address. */
export const displayOf = (address: string) => `${address}${DISPLAY}`

const leaveFullScreen = () => {
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
}
const fillScreen = () => {
  // An iPhone has no such thing, and it is only an extra.
  document.documentElement
    .requestFullscreen?.()
    .then(() => {
      // Display mode may have been closed before the browser was ready.
      if (!window.location.hash.endsWith(DISPLAY)) leaveFullScreen()
    })
    .catch(() => {})
}

/** Opens something to be seen from across a room, with the whole screen where the browser allows it. */
export function openDisplay(address: string) {
  fillScreen()
  window.location.hash = displayOf(address)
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
  useEffect(() => leaveFullScreen, [])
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
