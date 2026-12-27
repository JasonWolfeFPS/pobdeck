import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { readCharacter } from './character.js'
import jolly from './characters/jolly.json'
import { music } from './music.js'
import { proofSheet } from './proof.js'
import { makeResident } from './resident.js'
import { makeStage } from './stage.js'

// This folder knows nothing about the page it is on. The Muse Room site and BotDeck's Room widget both use it.

/** The character that every room starts with, as a file. */
export const DEFAULT_CHARACTER = jolly

const FRAME_MS = 31 // 30 a second at most
const RATIO = 2
// How far off, beside the usual distance
const NEAREST = 0.3
const FURTHEST = 1.2

export const timeOfDay = (hours) =>
  hours >= 8 && hours < 16
    ? 'day'
    : (hours >= 16 && hours < 19) || (hours >= 6 && hours < 8)
      ? 'evening'
      : 'night'

/**
 * Draws a room into an element, which it fills. Nothing is drawn until `play` is first called, even
 * to pause it, so that nobody sees it before it has its character and settings.
 *
 * - `clock` gives the time as `{ hours, minutes }`
 * - `bubble` is an element for what the character says, and `words` gives the text for `hello`,
 *   `work` or `sleep`
 * - `view` is where it is seen from, as `viewed` gave it. `viewed` is called when that changes
 * - `zoom` lets the wheel or two fingers zoom, for a room that has a page to itself
 * - `drawn` is called once it can be seen
 * - `lost` is called if the browser takes the drawing away. The room is then of no more use
 */
export function makeRoom(
  holder,
  { clock, bubble, words, drawn, lost, view, viewed, zoom = false },
) {
  const canvas = document.createElement('canvas')
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    stencil: true,
  })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.setClearColor(0, 0)
  holder.append(canvas)

  const stage = makeStage(renderer, clock)
  const { scene } = stage
  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 80)

  let choice = 'clock'
  let wants = 'routine'
  let time = timeOfDay(clock().hours)
  let ambled = true
  /** Works by day, potters about, and sleeps at night, unless asked for something. */
  const routine = () => {
    if (wants !== 'routine') return wants
    if (time === 'night') return 'sleep'
    ambled = time !== 'day' || !ambled
    return ambled ? 'walk' : 'work'
  }
  const resident = makeResident(readCharacter(jolly).character, { routine })
  scene.add(resident.root)
  const footing = stage.under(0, 0, 1.05, 0.95, 0.5)
  footing.position.y = 0.027
  footing.renderOrder = 2

  // ---- The camera ----
  const controls = new OrbitControls(camera, canvas)
  Object.assign(controls, {
    enableDamping: true,
    dampingFactor: 0.07,
    enablePan: false,
    // Zooming is below, because the room follows whoever it is close to.
    enableZoom: false,
    minPolarAngle: 0.7,
    maxPolarAngle: 1.42,
    minAzimuthAngle: 0.12,
    maxAzimuthAngle: 1.45,
  })
  // A finger moving up or down scrolls the page that the room is on.
  canvas.style.touchAction = zoom ? 'none' : 'pan-y'
  const middle = new THREE.Vector3(0, 0.95, 0)
  const target = middle.clone()
  const gap = new THREE.Vector3()
  let close = false
  let sharp = RATIO
  let slow = 0
  let reach = 16
  const within = (value, least, most, usual) =>
    Number.isFinite(value) ? Math.min(most, Math.max(least, value)) : usual
  let near = within(view?.near, NEAREST, FURTHEST, 1)
  gap.setFromSphericalCoords(
    reach,
    within(view?.up, controls.minPolarAngle, controls.maxPolarAngle, 1.1),
    within(view?.round, controls.minAzimuthAngle, controls.maxAzimuthAngle, Math.PI / 4),
  )
  camera.position.copy(middle).add(gap)
  controls.target.copy(middle)

  function size() {
    const { clientWidth: w, clientHeight: h } = holder
    if (!w || !h) return false
    renderer.setPixelRatio(Math.min(devicePixelRatio, sharp))
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    const seen = Math.tan((camera.fov * Math.PI) / 360) * 2
    // The room is about 9.1 across from corner to corner, and 6.9 high.
    const whole = Math.max(9.1 / camera.aspect, 7.8) / seen
    reach = close ? Math.min(whole, Math.max(5.6, 2 / (seen * camera.aspect))) : whole
    reach *= near
    return true
  }
  /** Where the camera has to look, and how far from it. */
  function aim() {
    target.copy(close ? resident.root.position : middle)
    if (!close) return
    if (resident.place === 'sleep') target.z -= 0.45 * resident.seat
    target.y = resident.place === 'sleep' ? 0.75 : 0.68 + resident.root.position.y
  }
  function moveCamera(amount) {
    aim()
    const shift = target.sub(controls.target).multiplyScalar(amount)
    controls.target.add(shift)
    camera.position.add(shift)
    gap.copy(camera.position).sub(controls.target)
    const far = gap.length()
    camera.position
      .copy(controls.target)
      .addScaledVector(gap.normalize(), far + (reach - far) * amount)
  }

  // ---- What it shows ----
  let now = 0
  let saidUntil = 0
  const tip = new THREE.Vector3()
  const hush = () => {
    saidUntil = 0
    bubble.hidden = true
  }
  function say(what) {
    bubble.textContent = words(what)
    bubble.hidden = false
    saidUntil = now + 2.4
  }

  function draw(dt) {
    now += dt
    const t = now
    stage.light(time, dt ? 1 - Math.exp(-dt * 2.6) : 1)
    if (dt) resident.update(t, dt, music.beat(t))
    const { position } = resident.root
    footing.position.x = position.x
    footing.position.z = position.z
    footing.visible = position.y < 0.2
    const lying = resident.place === 'sleep' ? resident.seat : 0
    stage.fill.position.set(
      position.x + 0.95 - lying * 0.6,
      1.5 + lying * 0.25,
      position.z + 1.05 - lying * 1.1,
    )
    stage.drawBlanket(resident.cover, t)
    const asleep = resident.place === 'sleep' && resident.mode === 'sleep'
    stage.zeds.forEach((z, i) => {
      const p = (t * 0.28 + i / 3) % 1
      z.visible = asleep
      if (!asleep) return
      resident.head(z.position)
      z.position.x += 0.2 + Math.sin(p * 5 + i) * 0.05
      z.position.y += 0.28 + p * 0.55
      z.scale.setScalar(0.1 + p * 0.1)
      z.material.opacity = Math.sin(p * Math.PI)
    })
    const dancing = resident.mode === 'dance'
    if (dancing) stage.record.rotation.y -= dt * 3.2
    stage.armOf.rotation.y += ((dancing ? -0.62 : 0) - stage.armOf.rotation.y) * Math.min(1, dt * 5)
    stage.snow(t, dt)

    moveCamera(dt ? 1 - Math.exp(-dt * 3.5) : 1)
    controls.update()
    renderer.render(scene, camera)
    if (!seen) {
      seen = true
      drawn?.()
    }

    if (bubble.hidden) return
    if (t > saidUntil) return hush()
    resident.head(tip)
    tip.y += 0.47
    tip.project(camera)
    const x = ((tip.x + 1) / 2) * holder.clientWidth
    const y = ((1 - tip.y) / 2) * holder.clientHeight
    bubble.style.translate = `${x}px ${y}px`
  }

  // ---- Playing and pausing ----
  let ready = false
  let seen = false
  let playing = false
  let gone = false
  let loud = false
  let before = 0
  /** Draws once if nothing else is about to. */
  const still = () => {
    if (ready && !playing && !gone && holder.clientWidth) draw(0)
  }
  function frame(ms) {
    if (before && ms - before < FRAME_MS) return
    const passed = before ? ms - before : 16
    // Draws less finely on a device that cannot keep up.
    slow = passed > 48 && passed < 500 ? slow + 1 : Math.max(0, slow - 0.5)
    if (slow > 45 && sharp > 0.8) {
      sharp = Math.min(sharp, devicePixelRatio) * 0.75
      slow = 0
      size()
    }
    before = ms
    draw(Math.min(0.1, passed / 1000))
  }
  function sound() {
    // Browsers allow no sound before someone has touched the page.
    const allowed = navigator.userActivation?.hasBeenActive ?? true
    if (playing && wants === 'dance') music.start(loud && allowed, now)
    else music.stop()
  }
  const touched = () => loud && sound()
  document.addEventListener('pointerup', touched, { once: true })
  function settle() {
    if (wants !== 'routine') return wants
    return time === 'night' ? 'sleep' : time === 'day' ? 'work' : playing ? 'walk' : 'idle'
  }
  /** Follows a change of time or of what is wanted: by moving there, or at once in a still room. */
  function follow() {
    const mode = settle()
    if (playing) resident.set(mode, now)
    else resident.jump(mode === 'walk' ? 'idle' : mode, now)
    still()
  }
  function tick() {
    stage.tick()
    const next = choice === 'clock' ? timeOfDay(clock().hours) : choice
    if (next === time) return
    time = next
    if (wants === 'routine') follow()
  }
  let minutes

  controls.addEventListener('change', () => {
    // A still room turns only while it is dragged.
    if (!playing && turning) still()
  })
  let turning = false
  let settling
  controls.addEventListener('start', () => {
    turning = true
    controls.enableDamping = playing
  })
  const tell = () =>
    viewed?.({ round: controls.getAzimuthalAngle(), up: controls.getPolarAngle(), near })
  controls.addEventListener('end', () => {
    turning = false
    // It goes on turning for a moment after it is let go.
    clearTimeout(settling)
    settling = setTimeout(tell, 500)
  })
  function zoomBy(amount) {
    near = within(near * amount, NEAREST, FURTHEST, 1)
    size()
    still()
    tell()
  }
  const fingers = new Map()
  const spread = () => {
    const [a, b] = [...fingers.values()]
    return Math.hypot(a[0] - b[0], a[1] - b[1])
  }
  if (zoom) {
    canvas.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault()
        zoomBy(Math.exp(Math.max(-100, Math.min(100, event.deltaY)) * 0.0015))
      },
      { passive: false },
    )
    canvas.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'touch')
        fingers.set(event.pointerId, [event.clientX, event.clientY])
    })
    canvas.addEventListener('pointermove', (event) => {
      if (!fingers.has(event.pointerId)) return
      const was = fingers.size === 2 && spread()
      fingers.set(event.pointerId, [event.clientX, event.clientY])
      if (was) zoomBy(was / Math.max(1, spread()))
    })
    for (const end of ['pointerup', 'pointercancel']) {
      canvas.addEventListener(end, (event) => fingers.delete(event.pointerId))
    }
  }

  const ray = new THREE.Raycaster()
  const spot = new THREE.Vector2()
  let down = [0, 0]
  canvas.addEventListener('pointerdown', (event) => (down = [event.clientX, event.clientY]))
  canvas.addEventListener('pointerup', (event) => {
    if (!playing || Math.hypot(event.clientX - down[0], event.clientY - down[1]) > 6) return
    const box = canvas.getBoundingClientRect()
    spot.set(
      ((event.clientX - box.left) / box.width) * 2 - 1,
      1 - ((event.clientY - box.top) / box.height) * 2,
    )
    ray.setFromCamera(spot, camera)
    resident.head(tip).lerp(resident.root.position, 0.35)
    if (ray.ray.distanceToPoint(tip) > 0.5) return
    if (resident.mode === 'work' || resident.mode === 'sleep') return say(resident.mode)
    if (resident.mode !== 'dance') resident.set('wave', now)
    say('hello')
  })
  canvas.addEventListener('webglcontextlost', () => {
    if (gone) return
    api.dispose()
    lost()
  })

  const watch = new ResizeObserver(() => {
    if (!size()) return
    moveCamera(1)
    still()
  })
  watch.observe(holder)
  resident.jump(settle(), now)

  const api = {
    /** Moves, or stops moving and drawing. */
    play(on) {
      if (gone) return
      const first = !ready
      ready = true
      if (first && !on) still()
      if (on === playing) return
      playing = on
      before = 0
      controls.enableDamping = on
      clearInterval(minutes)
      if (on) {
        minutes = setInterval(tick, 15_000)
        tick()
      } else hush()
      sound()
      renderer.setAnimationLoop(on ? frame : null)
    },
    /** `clock`, or always `day`, `evening` or `night`. */
    setTime(next) {
      if (next === choice) return
      choice = next
      tick()
      still()
    },
    /** `work`, `sleep` or `dance`, or `routine` for whatever suits the time. */
    ask(next) {
      if (next === wants) return
      wants = next
      sound()
      follow()
    },
    sound(on) {
      loud = on
      sound()
    },
    closeUp(on) {
      close = on
      size()
      still()
    },
    /**
     * Changes the character for one from a file, or for Jolly if there is none. Returns what is wrong
     * with the file, if anything. How it looks is for `measure.js` to check, which takes seconds.
     */
    wear(file) {
      const { character, problems } = readCharacter(file ?? jolly)
      if (problems.length) return problems
      try {
        resident.wear(character)
      } catch (error) {
        return [error.message]
      }
      if (!playing) resident.jump(settle(), now)
      still()
      return []
    },
    /** The character from every side, as a picture to compare with those it was made from. */
    picture: () => proofSheet(renderer, resident.look, scene.environment),
    dispose() {
      if (gone) return
      api.play(false)
      gone = true
      clearTimeout(settling)
      document.removeEventListener('pointerup', touched)
      watch.disconnect()
      controls.dispose()
      scene.traverse((thing) => {
        thing.geometry?.dispose()
        for (const material of [thing.material].flat()) {
          material?.map?.dispose()
          material?.dispose()
        }
      })
      scene.environment.dispose()
      renderer.dispose()
      // Browsers allow only a few 3D views at once, and are slow to notice that one is finished with.
      renderer.forceContextLoss()
      canvas.remove()
    },
    /** For checking it. */
    inside: { stage, resident, renderer, camera, controls, draw },
  }
  return api
}
