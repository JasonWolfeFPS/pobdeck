import * as THREE from 'three'
import { MODES } from './character.js'
import { makeFigure } from './figure.js'
import { furUniforms } from './fur.js'
import { BED, EDGE, blanketAt } from './bed.js'
import { laptop, onKeys, onLap } from './laptop.js'
import { HIPS, PLACES, gentle, poseAt } from './places.js'
import { bunch } from './shapes.js'

/** Places to stroll to, and which way to face there. */
const SPOTS = [
  { x: 0.55, z: 0.95, face: 0.75 },
  { x: -1.25, z: 0.55, face: -Math.PI / 2 - 0.25 },
  { x: 0.1, z: -1.55, face: Math.PI - 0.3 },
  { x: 0.95, z: 0.2, face: 0.5 },
  { x: 0.2, z: 1.5, face: 0.95 },
]

/** Frees everything a character drew, so that changing characters does not use more and more memory. */
function discard(thing) {
  thing.traverse((m) => {
    m.geometry?.dispose()
    for (const material of [m.material].flat()) {
      material?.map?.dispose()
      material?.dispose()
    }
    if (m.isInstancedMesh) m.dispose()
    m.skeleton?.dispose()
  })
  thing.removeFromParent()
}

/** `routine` says what the character does next when left alone; `calm` moves without walking about. */
export function makeResident(look, { routine = () => 'walk', calm = false } = {}) {
  const root = bunch()
  const tip = bunch() // leans back about the hips, to lie down
  tip.position.y = HIPS
  const hop = bunch() // moves up and leans
  root.add(tip)
  tip.add(hop)
  let fig
  let lap

  function wear(next) {
    // Built first, so that a character that cannot be made leaves the old one in place.
    const made = makeFigure(next)
    const desk = laptop(next.laptop)
    if (fig) for (const old of [fig.body, ...fig.legs, lap]) discard(old)
    fig = made
    lap = desk
    onLap(lap, fig)
    hop.add(fig.body, lap)
    tip.add(...fig.legs)
    look = next
    fig.show('normal')
  }
  wear(look)

  const at = {
    mode: 'idle',
    since: 0,
    blink: 2,
    heading: 0.75,
    want: 0.75,
    path: [],
    face: 0.75,
    next: 6,
    place: null,
    s: 0,
    way: 1,
    off: { x: 0, y: 0, z: 0, face: 0 },
    then: null,
    edge: EDGE.made,
  }
  // Where each hand is reaching, in the body, and how much it is.
  const hands = [-1, 1].map((side) => ({
    side,
    amount: 0,
    to: new THREE.Vector3(),
    goal: new THREE.Vector3(),
  }))
  const rule = { edge: EDGE.made, body: 0, legs: 0, high: 0.53 }
  root.rotation.y = at.heading
  root.position.set(SPOTS[0].x, 0, SPOTS[0].z)

  const ease = (from, to, dt, speed) => from + (to - from) * (1 - Math.exp(-dt * speed))
  const within = (v, most) => Math.min(most, Math.max(-most, v))
  /** Turns the shorter way round, and no faster than `most` in a second. */
  const turn = (from, to, dt, speed, most = 5) =>
    from +
    within(
      Math.atan2(Math.sin(to - from), Math.cos(to - from)) * (1 - Math.exp(-dt * speed)),
      most * dt,
    )
  const SWINGS = new Set(['left', 'right', 'leftX', 'rightX'])
  const pose = {
    y: 0,
    lean: 0,
    tilt: 0,
    squash: 1,
    left: 0.3,
    right: 0.3,
    leftX: 0,
    rightX: 0,
    footL: 0,
    footR: 0,
    spin: 0,
    legL: 0,
    legR: 0,
    nod: 0,
    look: 0,
    hold: 0,
    lap: 0,
    tuck: 0,
    bendL: 0.1,
    bendR: 0.1,
  }

  const enter = (mode, now) => {
    at.mode = mode
    at.since = now
    at.next = now + 5 + Math.random() * 5
  }
  const walkTo = (x, z, face, then, now) => {
    at.path = []
    // The bed and the armchair are both on the right, with the bed's head between them.
    if (x > 1.3 && root.position.x > 1.3 && Math.abs(z - root.position.z) > 0.6)
      at.path.push([1.15, 0.1])
    at.path.push([x, z])
    at.face = face
    at.then = then
    enter('walk', now)
  }
  /** Starts on the way into a place, from wherever the character is standing. */
  const settle = (place, now) => {
    const k = poseAt(PLACES[place], 0)
    const p = root.position
    Object.assign(at, {
      place,
      s: 0,
      way: 1,
      off: {
        x: p.x - k.x,
        y: p.y - k.y,
        z: p.z - k.z,
        face: Math.atan2(Math.sin(at.heading - k.face), Math.cos(at.heading - k.face)),
      },
    })
    enter('settle', now)
  }

  /** What the character is asked to do: any of the modes. */
  function set(mode, now) {
    if (at.mode === mode || !MODES.includes(mode)) return
    if (calm && !['wave', 'dance'].includes(mode)) {
      at.place = PLACES[mode] ? mode : null
      at.off = { x: 0, y: 0, z: 0, face: 0 }
      if (at.place) at.s = PLACES[mode].end
      else {
        at.want = at.heading = 0.75
        root.position.set(SPOTS[0].x, 0, SPOTS[0].z)
      }
      return enter(mode === 'walk' ? 'idle' : mode, now)
    }
    if (at.place) {
      if (calm) {
        set('idle', now)
        return enter(mode, now)
      }
      // The way out is the way in, backwards, so it can start from any point.
      at.way = at.place === mode ? 1 : -1
      at.then = at.place === mode ? null : mode
      if (at.mode !== 'settle') enter('settle', now)
    } else if (PLACES[mode]) {
      const { x, z, face } = PLACES[mode].keys[0]
      walkTo(x, z, face, mode, now)
    } else if (mode === 'walk') {
      const others = SPOTS.filter(
        (s) => Math.hypot(s.x - root.position.x, s.z - root.position.z) > 0.4,
      )
      const s = others[Math.floor(Math.random() * others.length)]
      walkTo(s.x, s.z, s.face, null, now)
    } else enter(mode, now)
  }

  /** Puts the character straight into a place or a mode, for a room that starts still. */
  function jump(mode, now) {
    calm = true
    at.mode = ''
    set(mode, now)
    calm = false
    at.way = 1
    at.then = null
    at.path = []
    if (at.place) at.edge = poseAt(PLACES[at.place], at.s).edge
    // Long enough for the arms to get where they are going.
    for (let i = 0; i < 40; i++) update(now, 1 / 30, 0)
  }

  function update(now, dt, beat) {
    furUniforms.uTime.value = now
    const holding = Boolean(fig.held && fig.heldWhen.includes(at.mode))
    const { rest } = fig
    const breath = Math.sin(now * 2.1)
    const go = {
      y: 0,
      lean: 0,
      tilt: 0,
      squash: 1 + breath * 0.011,
      left: rest,
      right: rest,
      leftX: 0,
      rightX: 0,
      footL: 0,
      footR: 0,
      spin: 0,
      legL: 0,
      legR: 0,
      nod: 0,
      look: 0,
      hold: holding ? 1 : 0,
      lap: 0,
      tuck: holding ? 1 : 0,
      bendL: 0.1,
      bendR: 0.1,
    }
    let snap = 9
    for (const hand of hands) hand.want = hand.tap = 0
    if (holding) {
      go.left = go.right = 0.09
      go.leftX = go.rightX = 0.98
    }

    if (at.mode === 'settle') {
      const { end, out, slow } = PLACES[at.place]
      at.s +=
        at.way *
        dt *
        (at.way < 0 && slow && at.s > slow[0] && at.s < slow[1] ? 0.85 : at.way < 0 ? 1.15 : 1)
      if (at.way > 0 && at.s >= end) {
        at.s = end
        enter(at.place, now)
      } else if (at.way < 0 && at.s <= out) {
        const then = at.then
        at.then = at.place = null
        at.want = at.heading
        enter('idle', now)
        if (then && then !== 'idle') set(then, now)
      }
    }
    const k = at.place && poseAt(PLACES[at.place], at.s)
    let showing = 'normal'
    const t = now - at.since

    if (at.mode === 'idle') {
      go.tilt = Math.sin(now * 0.7) * 0.02
      go.look = Math.sin(now * 0.43) * 0.22 * Math.max(0, Math.sin(now * 0.19))
      if (!holding) {
        go.left += breath * 0.03
        go.right += breath * 0.03
      }
      if (now > at.next && !calm) {
        const next = routine()
        at.next = now + 4
        if (next !== 'idle') set(next, now)
      }
    } else if (at.mode === 'walk') {
      const [x, z] = at.path[0]
      const [dx, dz] = [x - root.position.x, z - root.position.z]
      const left = Math.hypot(dx, dz)
      if (left < 0.03) {
        at.path.shift()
        if (!at.path.length) {
          const then = at.then
          at.then = null
          at.want = at.face
          if (PLACES[then]) settle(then, now)
          else enter('idle', now)
        }
      } else {
        at.want = Math.atan2(dx, dz)
        const off = Math.abs(
          Math.atan2(Math.sin(at.want - at.heading), Math.cos(at.want - at.heading)),
        )
        const step = Math.min(left, 0.55 * dt * Math.max(0, 1 - off))
        root.position.x += (dx / left) * step
        root.position.z += (dz / left) * step
        const s = Math.sin(now * 8)
        go.tilt = s * 0.075
        go.y = Math.abs(s) * 0.022
        go.footL = Math.max(0, s) * 0.07
        go.footR = Math.max(0, -s) * 0.07
        if (!holding) {
          go.leftX = s * 0.45
          go.rightX = -s * 0.45
          go.bendL = go.bendR = 0.3
        }
        snap = 18
      }
    } else if (at.mode === 'wave') {
      at.want = 0.78
      go.right = 2.55 + Math.sin(t * 13) * 0.32
      go.tilt = 0.07
      go.bendR = 0
      const jump = Math.max(0, Math.sin(Math.min(t, 0.5) * 2 * Math.PI))
      go.y = jump * 0.13
      go.squash += jump * 0.05
      snap = 14
      if (t > 2.1) enter('idle', now)
    } else if (at.mode === 'dance') {
      at.want = 0.78
      const pulse = Math.abs(Math.sin(beat * Math.PI))
      const sway = Math.sin(beat * Math.PI)
      const bar = Math.floor(beat / 8) % 4
      go.y = pulse * 0.085
      go.squash = 0.95 + pulse * 0.09
      go.tilt = sway * 0.13
      go.nod = pulse * 0.1
      go.footL = Math.max(0, sway) * 0.08
      go.footR = Math.max(0, -sway) * 0.08
      if (bar === 0) {
        go.left = 0.75 + sway * 0.55
        go.right = 0.75 - sway * 0.55
      } else if (bar === 1) {
        go.left = 2.45 + sway * 0.3
        go.right = 2.45 - sway * 0.3
      } else if (bar === 2) {
        go.left = 0.5
        go.right = 0.5
        go.leftX = sway * 1.15
        go.rightX = -sway * 1.15
        go.spin = Math.sin(beat * Math.PI * 0.5) * 0.55
      } else {
        go.left = go.right = 1.5 + pulse * 0.25
        // Two turns, starting and ending facing front.
        const p = (beat % 8) / 8
        go.spin = p * p * (3 - 2 * p) * Math.PI * 4
      }
      snap = 26
    } else if (at.mode === 'work') {
      // Types in bursts, and now and then looks up to think.
      const thinking = Math.sin(now * 0.37) > 0.8
      const tap = thinking ? 0 : Math.max(0, Math.sin(now * 0.9 + 1))
      go.nod = thinking ? -0.12 : 0.1
      go.look = thinking ? 0.3 : Math.sin(now * 0.6) * 0.05
      for (const [i, hand] of hands.entries()) {
        hand.want = 1
        onKeys(hand.goal, hand.side, fig, Math.sin(now * (1.7 + i * 0.6)) * 0.8 * tap)
        hand.tap = Math.max(0, Math.sin(now * (15 + i * 2.3) + i * 2)) * 0.034 * tap
      }
    } else if (at.mode === 'sleep') {
      go.squash = 1 + Math.sin(now * 1.25) * 0.016
      showing = 'asleep'
      go.nod = 0.22
      go.look = 0.16
      snap = 5
    }

    if (k) {
      for (const it of ['x', 'y', 'z', 'face']) at.off[it] *= Math.exp(-dt * 6)
      root.position.set(k.x + at.off.x, k.y + at.off.y, k.z + at.off.z)
      at.heading = at.want = k.face + at.off.face
      go.tuck = k.tuck
      if (at.mode === 'settle') {
        go.squash *= k.squash
        go.lean = k.lean
        go.tilt = k.tilt
        go.left = go.right = rest + k.up
        go.leftX = go.rightX = -k.back
        snap = 16
        const { slow } = PLACES[at.place]
        if (slow && at.s > slow[0] && at.s < slow[1]) {
          const most = Math.sin((Math.PI * (at.s - slow[0])) / (slow[1] - slow[0]))
          if (most > 0.35) showing = 'yawn'
          go.nod = -0.16 * most
          snap = 8
          if (at.way > 0) {
            // A yawn on the way in, behind one hand.
            hands[1].want = most > 0.25 ? 1 : 0
            hands[1].goal.copy(fig.mouth)
            hands[1].goal.x += 0.05
            hands[1].goal.y -= 0.045
            hands[1].goal.z += fig.hand.deep + 0.03
          } else if (most > 0.25) {
            // A stretch on the way out.
            go.left = go.right = 2.5
            go.squash += 0.05 * most
          }
        } else if (at.place === 'sleep' && at.s > PLACES.sleep.end - 0.5)
          showing = at.way > 0 ? 'asleep' : 'normal'
      }
    }
    for (const key of Object.keys(pose)) {
      if (key === 'spin') pose.spin = turn(pose.spin, at.mode === 'dance' ? go.spin : 0, dt, 12, 6)
      else {
        const to = ease(pose[key], go[key], dt, snap)
        // Arms take a moment, however far they have to go.
        pose[key] = SWINGS.has(key) ? pose[key] + within(to - pose[key], 9 * dt) : to
      }
    }
    if (k) {
      // These keep time with where the body is.
      pose.legL = pose.legR = k.bend
      pose.lap = k.lap
    }
    if (!k) at.heading = turn(at.heading, at.want, dt, 5)
    root.rotation.y = at.heading + pose.spin
    tip.rotation.x = k ? k.tip : 0
    hop.position.y = pose.y - HIPS
    hop.rotation.set(pose.lean, 0, pose.tilt)
    const thin = 1 / Math.sqrt(pose.squash)
    fig.body.scale.set(thin, pose.squash, thin)
    if (fig.turn) fig.turn.rotation.set(pose.nod, pose.look, 0)
    for (const [i, [foot, bend]] of [
      [pose.footL, pose.legL],
      [pose.footR, pose.legR],
    ].entries()) {
      fig.legs[i].position.y = fig.hip + foot + pose.y * 0.8 - HIPS
      fig.legs[i].rotation.x = -bend
    }

    const inBed = k && at.place === 'sleep'
    // The blanket is made up again behind someone who has left.
    at.edge = inBed
      ? k.edge + (at.edge - k.edge) * Math.exp(-dt * 14)
      : ease(at.edge, EDGE.made, dt, 2.5)
    Object.assign(rule, {
      high: fig.high,
      edge: at.edge,
      body: inBed ? k.body : 0,
      legs: inBed ? k.legs : 0,
    })
    if (inBed && k.hold > 0.05) {
      fig.body.updateWorldMatrix(true, false)
      const cover = blanketAt(rule)
      for (const hand of hands) {
        const [x, y, z] = cover(0.5 + hand.side * 0.13, 0.03)
        hand.want = k.hold
        fig.body.worldToLocal(hand.goal.set(BED.x + x, y + fig.hand.deep * 0.8, BED.z + z))
      }
    } else if (inBed && k.fold > 0.05) {
      for (const hand of hands) {
        hand.want = k.fold
        hand.goal.set(hand.side * 0.15 + 0.12 - k.sweep * 0.26, 0.54, 0.36)
      }
    }
    for (const [i, hand] of hands.entries()) {
      const arm = fig.arms[i]
      arm.swing(
        i ? pose.right : pose.left,
        i ? pose.rightX : pose.leftX,
        i ? pose.bendR : pose.bendL,
      )
      if (hand.want && hand.amount < 0.02) arm.hand(hand.to)
      if (hand.want) hand.to.lerp(hand.goal, 1 - Math.exp(-dt * 14))
      hand.amount += within(hand.want - hand.amount, 3.5 * dt)
      hand.to.y += hand.tap
      arm.reach(hand.to, gentle(hand.amount))
      hand.to.y -= hand.tap
    }
    fig.tuck(pose.tuck)
    lap.visible = pose.lap > 0.02
    lap.scale.setScalar(Math.max(0.01, pose.lap))
    const doing = at.place ?? (at.mode === 'settle' ? 'idle' : at.mode)
    for (const { when, object } of fig.items) object.visible = when.includes(doing)
    if (fig.held) {
      fig.held.visible = pose.hold > 0.02
      fig.held.scale.setScalar(Math.max(0.01, pose.hold))
    }

    if (now > at.blink) at.blink = now + 2 + Math.random() * 3.5
    const left = at.blink - now
    const lid = left < 0.14 ? 0.1 + Math.abs(left - 0.07) * 9 : 1
    for (const eye of fig.eyes) eye.scale.y = Math.min(1, lid)
    fig.show(
      at.mode === 'dance'
        ? Math.floor(beat / 8) % 2
          ? 'grin'
          : 'smile'
        : at.mode === 'wave'
          ? t < 0.45
            ? 'surprised'
            : 'smile'
          : showing,
    )
  }

  return {
    root,
    update,
    set,
    jump,
    wear,
    get mode() {
      return at.mode
    },
    get look() {
      return look
    },
    /** The middle of the head, for the speech bubble and for taps. */
    head: (out) => tip.localToWorld(out.set(0, 0.95 - HIPS, 0)),
    /** How far into a place the character is, 0 to 1. */
    get seat() {
      return at.place ? at.s / PLACES[at.place].end : 0
    },
    /** How the blanket lies. */
    get cover() {
      return rule
    },
    /** For checking: where the hands, head and feet are. */
    points: () => (
      root.updateMatrixWorld(true),
      [
        ...fig.arms.map((a) => fig.body.localToWorld(a.hand(new THREE.Vector3()))),
        tip.localToWorld(new THREE.Vector3(0, 0.95 - HIPS, 0)),
        ...fig.legs.map((l) => l.localToWorld(new THREE.Vector3(0, -HIPS, 0))),
      ]
    ),
    get inner() {
      return { fig, hands, lap, at }
    },
    get place() {
      return at.place
    },
  }
}
