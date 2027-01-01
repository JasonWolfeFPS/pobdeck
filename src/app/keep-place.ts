import { isSaving, onSaved } from './action.js'

const CONTROLS = 'a[href], button, input, select, textarea, summary, [contenteditable="true"]'
const FIELDS = 'input:not([type="checkbox"], [type="radio"]), select, textarea'
/** How long a button has to be switched on again once all is saved. */
const SETTLED_MS = 100

const canFocus = (element: Element): element is HTMLElement =>
  element instanceof HTMLElement &&
  !element.matches(':disabled, [tabindex="-1"]') &&
  element.checkVisibility({ visibilityProperty: true })

/** What can be used in this element, in order, and the element itself if it can. */
const controlsIn = (element: Element) =>
  [element, ...element.querySelectorAll(CONTROLS)].filter(
    (one) => one.matches(CONTROLS) && canFocus(one),
  ) as HTMLElement[]

/** Where the keyboard is: the element, and the way down to it from the root. */
interface Place {
  element: HTMLElement
  /** The nearest first. */
  path: { parent: Element; index: number }[]
}

function placeOf(element: HTMLElement, root: HTMLElement): Place {
  const path: Place['path'] = []
  for (let child: Element = element; child !== root && child.parentElement;) {
    const parent = child.parentElement
    path.push({ parent, index: [...parent.children].indexOf(child) })
    child = parent
  }
  return { element, path }
}

/** What is nearest to a place that can no longer be used: what took it, or else what came before. */
function nearest({ element, path }: Place, root: HTMLElement): HTMLElement | undefined {
  // Who has sent something is most likely to go on from what they typed.
  if (element.matches('[type="submit"]')) {
    const form = path.find(({ parent }) => parent instanceof HTMLFormElement)?.parent
    const field = form?.isConnected && [...form.querySelectorAll(FIELDS)].find(canFocus)
    if (field) return field
  }
  for (const { parent, index } of path) {
    if (!root.contains(parent)) continue
    const children = [...parent.children]
    for (const child of children.slice(index)) {
      const [first] = controlsIn(child)
      if (first) return first
    }
    for (const child of children.slice(0, index).reverse()) {
      const last = controlsIn(child).at(-1)
      if (last) return last
    }
  }
  return undefined
}

/**
 * Keeps the keyboard's place in a modal. A button that is taken away, or switched off while it
 * saves, loses the focus to the page behind, which cannot be used. This gives it back to the button
 * once that can be used again, or to what is nearest if it cannot.
 *
 * @param otherwise is focused if nothing else can be.
 * @returns what stops it.
 */
export function keepPlace(root: HTMLDialogElement, otherwise: () => HTMLElement | null) {
  let place: Place | null = null
  let byTouch = false
  let timer: ReturnType<typeof setTimeout> | undefined

  const isLost = () =>
    place !== null &&
    root.open &&
    // One that is switched off is let go a moment later.
    (document.activeElement === document.body ||
      (document.activeElement === place.element && !canFocus(place.element))) &&
    // One that is open over this one keeps its own.
    !root.querySelector('dialog[open]')

  function moveOn() {
    if (!place || !isLost()) return
    const found = nearest(place, root)
    // A touch screen's keyboard would come up over what was just done.
    if (found && !(byTouch && found.matches(FIELDS))) found.focus()
    else otherwise()?.focus({ preventScroll: byTouch })
  }
  function check() {
    clearTimeout(timer)
    const active = document.activeElement
    if (place?.element === active) place = placeOf(place.element, root)
    if (!place || !isLost()) return
    const { element } = place
    if (!root.contains(element)) moveOn()
    else if (canFocus(element)) element.focus()
    // It may only be off while it saves.
    else if (!isSaving()) timer = setTimeout(moveOn, SETTLED_MS)
  }

  const watch = new MutationObserver(check)
  const onFocus = ({ target }: FocusEvent) => {
    if (target instanceof HTMLElement && target !== root && target.closest('dialog') === root)
      place = placeOf(target, root)
  }
  const onPointer = ({ target, pointerType }: PointerEvent) => {
    byTouch = pointerType === 'touch'
    // Clicking on nothing gives up the place.
    if (!(target instanceof Node && place?.element.contains(target))) place = null
  }
  const onKey = () => (byTouch = false)
  root.addEventListener('focusin', onFocus)
  root.addEventListener('pointerdown', onPointer)
  root.addEventListener('keydown', onKey)
  watch.observe(root, { childList: true, subtree: true, attributeFilter: ['disabled'] })
  const stopWaiting = onSaved(check)
  return () => {
    clearTimeout(timer)
    stopWaiting()
    watch.disconnect()
    root.removeEventListener('focusin', onFocus)
    root.removeEventListener('pointerdown', onPointer)
    root.removeEventListener('keydown', onKey)
  }
}
