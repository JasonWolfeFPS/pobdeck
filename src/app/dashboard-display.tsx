import { Maximize, Minimize } from 'lucide-react'
import { useEffect, useState } from 'react'
import { CloseDisplay, useDisplay, useFullScreen } from './display.js'
import { t } from './language.js'
import { onUse } from './window.js'

/** How long the buttons stay after the last sign of somebody. */
const SHOWN_MS = 4000
/** So that the tap that shows a button cannot also press it. */
const TAP_MS = 400

function useSomebodyHere() {
  const [here, setHere] = useState(true)
  useEffect(() => {
    let showing: ReturnType<typeof setTimeout> | undefined
    let hiding: ReturnType<typeof setTimeout> | undefined
    const hideLater = () => {
      clearTimeout(hiding)
      hiding = setTimeout(() => setHere(false), SHOWN_MS)
    }
    const stop = onUse((event) => {
      hideLater()
      clearTimeout(showing)
      const isMouse = event instanceof PointerEvent && event.pointerType === 'mouse'
      showing = setTimeout(() => setHere(true), isMouse ? 0 : TAP_MS)
    })
    hideLater()
    return () => {
      stop()
      clearTimeout(showing)
      clearTimeout(hiding)
    }
  }, [])
  return here
}

/**
 * The only controls of a dashboard on display. They are in its margin, and out of sight until
 * somebody moves the mouse, touches the screen or presses Tab.
 */
export function DisplayControls({
  address,
  always,
}: {
  /** Where the dashboard is when it is not on display. */
  address: string
  /** Whether they stay in sight, for when there is no dashboard to see. */
  always: boolean
}) {
  useDisplay(address)
  const fullScreen = useFullScreen()
  const here = useSomebodyHere()
  const label = t(fullScreen?.on ? 'Leave full screen' : 'Fill the screen')
  return (
    <div className="deck-display-controls" data-shown={here || always || undefined}>
      <CloseDisplay address={address} />
      {fullScreen && (
        <button
          type="button"
          className="pds-button pds-icon-button"
          aria-label={label}
          title={label}
          onClick={fullScreen.toggle}
        >
          {fullScreen.on ? <Minimize aria-hidden="true" /> : <Maximize aria-hidden="true" />}
        </button>
      )}
    </div>
  )
}
