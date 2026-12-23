import { Group, Mesh, Quaternion, Vector3 } from 'three'
import type { BufferGeometry, Matrix4 } from 'three'
import { smooth } from '../sim/Noise.ts'
import { PLANK } from '../sim/Street.ts'
import type { Kind, Thing } from '../sim/Street.ts'
import { BLACK, Batch, Rig, WHITE, print } from './Ink.ts'
import type { Ink } from './Ink.ts'

// Still things are white. Anything that moves is black, so that you can always pick out what might hit you.

function lamp() {
  const b = new Batch()
  return b.tube(BLACK, 0.13, 0.9, {}, {}, 0.11).tube(WHITE, 0.07, 3.6, { y: 0.9 }, {}, 0.05).bar(WHITE, 0.045, [0, 4.45, 0], [0.9, 4.75, 0]).box(BLACK, 0.62, 0.12, 0.26, { x: 1.1, y: 4.7 }).geometry()
}
function bin() {
  const b = new Batch()
  b.taper(WHITE, 0.5, 0.92, 0.5, 0.62, 0.66, { y: 0.1 }).box(BLACK, 0.68, 0.09, 0.72, { y: 1.02 }).bar(BLACK, 0.035, [-0.25, 1.05, 0.4], [0.25, 1.05, 0.4])
  for (const x of [-0.27, 0.27]) b.tube(BLACK, 0.12, 0.08, { x: x - 0.04, y: 0.12, z: 0.26, rz: -Math.PI / 2 })
  return b.box(BLACK, 0.02, 0.2, 0.05, { x: 0.29, y: 0.55, z: -0.06 }).box(BLACK, 0.02, 0.2, 0.05, { x: 0.29, y: 0.55, z: 0.06 }).geometry()
}
/** A car, with its front towards -z. A white one has black windows, and a black one has white windows. */
function car(body: Ink, shape: number) {
  const b = new Batch(), glass: Ink = body === WHITE ? BLACK : WHITE
  const van = shape > 0.72, long = shape < 0.38
  b.box(body, 1.62, 0.52, 3.9, { y: 0.3 })
  // Glass lies flat against the cabin, which leans in: `up` metres up it, `tall` high, and between two places along it.
  const cabin = (w: number, h: number, l: number, tw: number, tl: number, z: number, panes: [number, number][], up: number, tall: number) => {
    b.taper(body, w, h, l, tw, tl, { y: 0.82, z })
    const lean = Math.atan2((w - tw) / 2, h), rake = Math.atan2((l - tl) / 2, h)
    for (const x of [-1, 1]) for (const [z0, z1] of panes) b.box(glass, 0.04, tall, z1 - z0, { x: x * (w / 2 - up * Math.tan(lean)), y: 0.82 + up, z: z + (z0 + z1) / 2, rz: x * lean })
    for (const e of [-1, 1]) b.box(glass, tw - 0.12, tall / Math.cos(rake), 0.04, { y: 0.82 + up, z: z + e * (l / 2 - up * Math.tan(rake)), rx: -e * rake })
  }
  if (van) cabin(1.6, 1.25, 2.9, 1.44, 2.6, 0.4, [[-1.3, -0.62]], 0.5, 0.56)
  else if (long) cabin(1.54, 0.62, 2.9, 1.26, 2.05, 0.42, [[-1, -0.24], [-0.14, 0.5], [0.6, 1.08]], 0.1, 0.42)
  else cabin(1.54, 0.64, 2.2, 1.26, 1.25, 0.2, [[-0.68, -0.06], [0.06, 0.66]], 0.1, 0.43)
  for (const x of [-1, 1]) for (const z of [-1.22, 1.22]) b.tube(BLACK, 0.33, 0.24, { x: x * 0.86 - 0.12, y: 0.33, z, rz: -Math.PI / 2 }, {}, 0.33, 18).tube(WHITE, 0.16, 0.02, { x: x * 0.86 + (x > 0 ? 0.12 : -0.14), y: 0.33, z, rz: -Math.PI / 2 }, {}, 0.16)
  for (const x of [-0.6, 0.6]) b.box(glass, 0.26, 0.13, 0.03, { x, y: 0.55, z: -1.96 }).box(glass, 0.2, 0.16, 0.03, { x, y: 0.55, z: 1.96 })
  b.box(glass, 0.5, 0.12, 0.03, { y: 0.4, z: 1.96 })
  return b
}
function learner() {
  const b = car(BLACK, 0.5)
  // The L-plate on the roof.
  b.box(WHITE, 0.72, 0.06, 0.72, { y: 1.46, z: 0.24 }).box(BLACK, 0.12, 0.03, 0.46, { x: -0.13, y: 1.52, z: 0.24 }).box(BLACK, 0.3, 0.03, 0.12, { x: 0.02, y: 1.52, z: 0.41 })
  return b.geometry()
}
/** The lights at the back, and the little lines around them that make them flash. */
function lights() {
  const b = new Batch()
  for (const x of [-0.6, 0.6]) {
    b.box(WHITE, 0.3, 0.24, 0.05, { x, y: 0.52, z: 1.97 })
    for (let i = -1; i <= 1; i++) b.bar(BLACK, 0.03, [x + i * 0.18 + Math.sign(x) * 0.1, 0.64 + (i ? 0.02 : 0.1), 2.12], [x + i * 0.34 + Math.sign(x) * 0.18, 0.7 + (i ? 0.06 : 0.3), 2.42])
  }
  return b.geometry()
}
function hole() {
  const b = new Batch(), l = 2.5, w = 1.9, edge: [number, number][] = []
  for (let i = 0; i < 22; i++) { const t = i / 22 * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), r = 1 / Math.max(Math.abs(c), Math.abs(s)) ** 0.8, j = 1 + (i % 2 ? 0.05 : -0.03); edge.push([c * r * w * 0.97 * j, s * r * l * 0.97 * j]) }
  b.poly(BLACK, edge, 0.035, {}, { one: true })
  b.box(WHITE, PLANK.half * 2 - 0.1, 0.07, l * 2 + 0.9, { y: 0.05 })
  for (const z of [-2.2, -0.7, 0.8, 2.3]) b.box(BLACK, 0.4, 0.02, 0.03, { x: (z * 7 % 3) * 0.04, y: 0.12, z })
  return b.geometry()
}
function cone() { return new Batch().box(BLACK, 0.44, 0.05, 0.44).add(new Batch().cone(WHITE, 0.16, 0.62).geometry(), WHITE, { y: 0.05 }, { one: true }).tube(BLACK, 0.118, 0.13, { y: 0.22 }, {}, 0.085).tube(BLACK, 0.066, 0.1, { y: 0.44 }, {}, 0.04).geometry() }
function bundle() {
  const b = new Batch()
  for (let i = 0; i < 4; i++) b.box(WHITE, 0.62, 0.11, 0.48, { x: (i % 2) * 0.03, y: i * 0.115, z: (i % 3) * 0.02, ry: (i % 2) * 0.06 })
  return b.box(BLACK, 0.68, 0.5, 0.07, { y: -0.01 }).box(BLACK, 0.08, 0.5, 0.56, { y: -0.01 }).box(BLACK, 0.4, 0.02, 0.05, { y: 0.47, x: -0.05, z: 0.15 }).geometry()
}
function ball() {
  const b = new Batch().ball(WHITE, 0.19, {}, { one: true, bold: true }), g = 1.618
  for (const [x, y, z] of [[0, 1, g], [0, -1, g], [0, 1, -g], [0, -1, -g], [1, g, 0], [-1, g, 0], [1, -g, 0], [-1, -g, 0], [g, 0, 1], [g, 0, -1], [-g, 0, 1], [-g, 0, -1]] as const) { const l = Math.hypot(x, y, z); b.ball(BLACK, 0.066, { x: x / l * 0.15, y: y / l * 0.15, z: z / l * 0.15 }, {}, 1) }
  return b.geometry()
}
/** Bones: the body, the head, the tail, and the legs from the front left. */
function dog() {
  const b = new Batch(); b.look = { one: 40, bold: true }
  b.bone = 0; b.bar(BLACK, 0.15, [0, 0.47, -0.24], [0, 0.46, 0.26], { one: 40 }, 0.13)
  b.bone = 1; b.bar(BLACK, 0.1, [0, 0, 0.04], [0, 0.18, -0.12], { one: 40 }).ball(BLACK, 0.135, { y: 0.22, z: -0.14 }).taper(BLACK, 0.12, 0.11, 0.2, 0.1, 0.16, { y: 0.13, z: -0.31 }); for (const x of [-0.1, 0.1]) b.box(BLACK, 0.05, 0.17, 0.1, { x: x * 1.15, y: 0.2, z: -0.08, rz: x * 3 }, { one: 41 }).ball(WHITE, 0.026, { x: x * 0.68, y: 0.27, z: -0.245 }, {}, 1)
  b.box(WHITE, 0.23, 0.05, 0.22, { y: 0.06, z: -0.02, rx: -0.5 }) // a collar
  b.bone = 2; b.bar(BLACK, 0.045, [0, 0, 0], [0, 0.3, 0.12], { one: 40 }, 0.03)
  for (let i = 0; i < 4; i++) { b.bone = 3 + i; b.bar(BLACK, 0.055, [0, 0, 0], [0, -0.35, 0], { one: 42 + i }, 0.045) }
  return b.geometry()
}
/** Bones: the body, the head, two legs and two arms. */
function child() {
  const b = new Batch(); b.look = { bold: true }
  b.bone = 0; b.taper(BLACK, 0.27, 0.4, 0.18, 0.31, 0.18, { y: 0.52 }, { one: 50 }).box(WHITE, 0.315, 0.07, 0.19, { y: 0.7 })
  b.bone = 1; b.ball(WHITE, 0.15, { y: 0.14 }).ball(BLACK, 0.158, { y: 0.16, z: 0.03, sy: 0.95 }); for (const x of [-0.055, 0.055]) b.ball(BLACK, 0.018, { x, y: 0.14, z: -0.145 }, {}, 1)
  for (let i = 0; i < 2; i++) { b.bone = 2 + i; b.bar(BLACK, 0.075, [0, 0, 0], [0, -0.2, 0]).bar(WHITE, 0.045, [0, -0.24, 0], [0, -0.42, 0]).box(BLACK, 0.1, 0.07, 0.2, { y: -0.52, z: -0.04 }) }
  for (let i = 0; i < 2; i++) { b.bone = 4 + i; b.bar(BLACK, 0.055, [0, 0, 0], [0, -0.3, 0]).ball(WHITE, 0.045, { y: -0.36 }) }
  return b.geometry()
}

export function paper() { return new Batch().tube(WHITE, 0.085, 0.42, { y: -0.21 }, { bold: true }, 0.085, 12).tube(BLACK, 0.09, 0.07, { y: -0.035 }, {}, 0.09, 12).tube(BLACK, 0.035, 0.424, { y: -0.212 }, {}, 0.035, 8).geometry() }

const made = new Map<string, BufferGeometry>()
const shared = (key: string, make: () => BufferGeometry) => { let g = made.get(key); if (!g) made.set(key, g = make()); return g }
const STILL: Partial<Record<Kind, () => BufferGeometry>> = { lamp, bin, hole, cone, bundle, ball }
const bone = (m: Matrix4, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => { m.makeRotationZ(rz); if (rx || ry) { q.setFromAxisAngle(X, rx).premultiply(r.setFromAxisAngle(Y, ry)); m.makeRotationFromQuaternion(q) } m.setPosition(x, y, z) }
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), q = new Quaternion(), r = new Quaternion()

/** Something in the way, and how it moves. */
class Item {
  readonly thing: Thing
  readonly root = new Group()
  private rig?: Rig
  private lights?: Mesh
  private stride = 0
  private face = 0
  /** Seconds since he hit it. */
  private struck = 0
  constructor(t: Thing) {
    this.thing = t
    if (t.kind === 'dog') { this.rig = new Rig(shared('dog', dog), 7); this.root.add(this.rig.mesh); this.face = Math.PI / 2 }
    else if (t.kind === 'child') { this.rig = new Rig(shared('child', child), 6); this.root.add(this.rig.mesh) }
    else if (t.kind === 'car') { this.root.add(print(shared('learner', learner))); this.lights = print(shared('lights', lights), false); this.root.add(this.lights); this.root.rotation.y = Math.PI / 2 }
    else if (t.kind === 'parked') { const kind = t.turn > 0.72 ? 0.8 : t.turn < 0.38 ? 0.2 : 0.5; this.root.add(print(shared(`car${kind}`, () => car(WHITE, kind).geometry()))); if (Math.round(t.turn * 100) % 2) this.root.rotation.y = Math.PI }
    else this.root.add(print(shared(t.kind, STILL[t.kind]!), t.kind !== 'hole' && t.kind !== 'lamp')) // a lamppost's shadow looks like something else to avoid
    if (t.kind === 'bin') this.root.rotation.y = -0.5 + t.turn
    this.update(0, 0)
  }
  update(dt: number, time: number) {
    const { thing: t, root } = this, p = root.position
    if (t.kind === 'bundle') { root.visible = !t.hit; p.set(t.x, Math.abs(Math.sin(time * 2.6)) * 0.1, -t.s); return }
    const x = p.x, z = p.z; p.set(t.x, 0, -t.s)
    if (t.hit) this.struck += dt
    const k = this.struck, over = smooth(0, 0.3, k)
    if (t.kind === 'bin') { root.rotation.order = 'YXZ'; root.rotation.x = -over * Math.PI / 2; p.y = over * 0.33; p.z -= over * 0.9 }
    else if (t.kind === 'lamp') root.rotation.x = -over * 0.16
    else if (t.kind === 'cone') { p.y = k ? Math.max(0.12, 0.12 + 3.4 * k - 7 * k * k) : 0; p.z -= Math.min(k, 0.6) * 5; root.rotation.x = Math.min(k, 0.55) * 14 }
    else if (t.kind === 'parked') root.rotation.z = k && k < 0.6 ? Math.sin(k * 40) * 0.03 * (1 - k / 0.6) : 0
    else if (t.kind === 'car') {
      const moving = t.t > 1.6 && t.t < 4.35; this.lights!.visible = t.t >= 0 && t.t < 5 && t.t % 0.44 < 0.24
      p.y = moving ? Math.abs(Math.sin(t.t * 23)) * 0.018 : 0
    } else if (t.kind === 'ball') {
      const go = t.t < 0 || t.t > 9 ? 0 : 1; root.visible = !!go
      p.y = 0.19 + (t.t < 3.4 ? Math.abs(Math.sin(t.t * 4.4)) * 0.75 : t.t < 5.4 ? 0 : 0.5); root.rotation.z = -x * 3; if (t.t > 5.4) p.x += 0.25
    } else if (t.kind === 'child') { root.visible = t.t >= 0 && t.t < 9.2; this.run(dt, Math.hypot(p.x - x, 0) / Math.max(dt, 0.001), t.t < 5.4 ? Math.PI / 2 : -Math.PI / 2, t) }
    else if (t.kind === 'dog') this.trot(dt, time, Math.hypot(p.x - x, p.z - z) / Math.max(dt, 0.001), Math.atan2(-(p.x - x), -(p.z - z)))
  }
  private run(dt: number, speed: number, face: number, t: Thing) {
    const b = this.rig!.bones, going = speed > 0.5 && speed < 9
    if (going) this.stride += dt * 11
    const s = going ? Math.sin(this.stride) : 0, up = going ? Math.abs(Math.cos(this.stride)) * 0.07 : 0, carrying = t.t > 5.2
    this.root.rotation.y = face; this.rig!.mesh.scale.setScalar(1.12)
    bone(b[0]!, 0, up, 0, going ? -0.18 : 0); bone(b[1]!, 0, 0.94 + up, going ? -0.17 : 0, 0, 0)
    bone(b[2]!, -0.08, 0.53 + up, 0, s * 0.95); bone(b[3]!, 0.08, 0.53 + up, 0, -s * 0.95)
    bone(b[4]!, -0.19, 0.88 + up, -0.12, carrying ? 1.2 : -s * 1.1); bone(b[5]!, 0.19, 0.88 + up, -0.12, carrying ? 1.2 : s * 1.1)
  }
  private trot(dt: number, time: number, speed: number, way: number) {
    const b = this.rig!.bones, t = this.thing, going = t.mood === 'chasing' && speed > 0.4, barking = t.mood === 'waiting' && t.t >= 0
    if (going) this.stride += dt * 17
    const want = going ? way : t.mood === 'waiting' ? -Math.PI / 2 : this.face, turn = Math.atan2(Math.sin(want - this.face), Math.cos(want - this.face)); this.face += turn * Math.min(1, dt * 12)
    this.root.rotation.y = this.face; this.rig!.mesh.scale.setScalar(1.35)
    const hop = barking ? Math.max(0, Math.sin(time * 13)) * 0.1 : going ? Math.abs(Math.sin(this.stride)) * 0.1 : 0, sit = t.mood === 'fed' || t.mood === 'bored' ? 1 : 0
    bone(b[0]!, 0, hop - sit * 0.07, 0, (going ? Math.sin(this.stride) * 0.13 : 0) + sit * 0.3)
    bone(b[1]!, 0, 0.52 + hop + sit * 0.05, -0.3, barking ? 0.35 * Math.sin(time * 13) + 0.2 : t.mood === 'fed' ? -0.5 + 0.2 * Math.sin(time * 9) : 0)
    bone(b[2]!, 0, 0.52 + hop - sit * 0.12, 0.3, 0, 0, Math.sin(time * (sit ? 7 : 16)) * 0.6)
    for (let i = 0; i < 4; i++) { const front = i < 2; bone(b[3 + i]!, (i % 2 ? 1 : -1) * 0.1, 0.4 + hop - (front ? 0 : sit * 0.16), front ? -0.23 : 0.24, going ? Math.sin(this.stride + (front ? 0 : 2.4) + (i % 2) * 0.5) * 1.05 : front ? 0 : sit * 1.2) }
  }
}

/** Everything in the way today. */
export class Things {
  readonly root = new Group()
  private items: Item[] = []
  set(things: Thing[]) { this.root.clear(); this.items = things.map(t => new Item(t)); this.root.add(...this.items.map(i => i.root)) }
  update(dt: number, time: number, s: number) {
    for (const i of this.items) { const near = Math.abs(i.thing.s - s) < 60; if (near) i.update(dt, time); else i.root.visible = false; if (near && !['ball', 'child', 'bundle'].includes(i.thing.kind)) i.root.visible = true }
  }
}
