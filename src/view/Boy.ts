import { Euler, Matrix4, Quaternion, Vector3 } from 'three'
import { clamp, lerp, smooth } from '../sim/Noise.ts'
import { BLACK, Batch, Rig, WHITE } from './Ink.ts'

// Metres, in the bike's own space: x is to his right, y is up and z is backwards. He is drawn a little larger than life.
const SIZE = 1.28
const [FRAME, FORK, FRONT, BACK, CRANK, BODY, HEAD, THIGH_L, SHIN_L, THIGH_R, SHIN_R, UPPER_L, FORE_L, UPPER_R, FORE_R, BAG, PAPERS] = Array.from({ length: 17 }, (_, i) => i) as [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number]
const WHEEL = 0.345, AXLE = 0.52, STEER = new Vector3(0, 0.86, -0.34), HUB = new Vector3(0, 0.33, 0.06), TURN = 0.15
const LEG = [0.4, 0.42] as const, ARM = [0.27, 0.27] as const
/** Joining numbers: shapes that share one have no line between them. */
const [LEFT_LEG, RIGHT_LEG, LEFT_ARM, RIGHT_ARM, TOP] = [11, 12, 13, 14, 15] as const

function build() {
  const b = new Batch()
  b.look = { bold: true }
  // The bike: a white frame and fat black tyres.
  b.bone = FRAME
  const seat = [0, 0.8, 0.24] as const, low = [0, HUB.y, HUB.z] as const, neck = [0, 0.74, -0.31] as const, rear = [0, WHEEL, AXLE] as const, one = { one: 20 }
  b.bar(WHITE, 0.026, low, seat, one).bar(WHITE, 0.026, low, neck, one).bar(WHITE, 0.026, [0, 0.7, 0.2], [0, 0.73, -0.3], one).bar(WHITE, 0.02, low, rear, one).bar(WHITE, 0.02, [0, 0.7, 0.2], rear, one)
  b.add(new Batch().ball(BLACK, 1, {}, {}, 1).geometry(), BLACK, { x: 0, y: 0.83, z: 0.27, sx: 0.085, sy: 0.04, sz: 0.15 }, { one: true })
  b.bone = FORK // measured from the steering joint
  const f = (x: number, y: number, z: number) => [x - STEER.x, y - STEER.y, z - STEER.z] as const
  b.bar(WHITE, 0.024, f(0, 0.93, -0.33), f(0, WHEEL, -AXLE), { one: 21 }).bar(WHITE, 0.02, f(-0.2, 0.97, -0.33), f(0.2, 0.97, -0.33), { one: 21 })
  for (const x of [-1, 1]) b.bar(BLACK, 0.032, f(x * 0.2, 0.97, -0.33), f(x * 0.29, 0.97, -0.26))
  for (const bone of [FRONT, BACK]) {
    b.bone = bone; b.ring(BLACK, WHEEL - 0.04, 0.04, { ry: Math.PI / 2 }).ball(WHITE, 0.045)
    for (let i = 0; i < 2; i++) { const c = Math.cos(i * Math.PI / 2) * (WHEEL - 0.05), s = Math.sin(i * Math.PI / 2) * (WHEEL - 0.05); b.bar(BLACK, 0.006, [0, -c, -s], [0, c, s], { one: 22 }) }
  }
  b.bone = CRANK; b.ring(BLACK, 0.07, 0.016, { ry: Math.PI / 2 }).bar(BLACK, 0.016, [0.05, 0, 0], [0.05, -TURN, 0]).bar(BLACK, 0.016, [-0.05, 0, 0], [-0.05, TURN, 0])

  // The boy: a white jumper and cap, black trousers and hair. Limbs hang down from their joints.
  b.bone = BODY // measured from the hips, with the back straight up
  b.taper(WHITE, 0.29, 0.44, 0.2, 0.36, 0.2, { y: -0.03 }, { one: TOP, bold: true }).ball(WHITE, 0.1, { y: 0.4, sx: 1.8, sy: 0.75 }, { one: TOP, bold: true })
  b.ball(BLACK, 0.15, { y: -0.04, sy: 0.75, sz: 0.85 }, { bold: true })
  b.tube(WHITE, 0.055, 0.12, { y: 0.42 }, { bold: true })
  // The strap goes over one shoulder and down to the bag.
  b.bar(BLACK, 0.022, [-0.13, 0.46, 0.06], [0.17, 0.02, 0.13], { one: 23 }).bar(BLACK, 0.022, [-0.13, 0.46, -0.06], [0.17, 0.02, -0.11], { one: 23 }).bar(BLACK, 0.022, [-0.13, 0.46, 0.06], [-0.13, 0.46, -0.06], { one: 23 })
  b.bone = HEAD
  b.ball(WHITE, 0.15, { y: 0.13, sz: 1.08 }, { bold: true }).ball(BLACK, 0.158, { y: 0.115, z: 0.022, sy: 0.88 }, { bold: true })
  b.ball(WHITE, 0.034, { x: 0.155, y: 0.1, z: -0.01 }).ball(WHITE, 0.034, { x: -0.155, y: 0.1, z: -0.01 }).ball(WHITE, 0.03, { y: 0.1, z: -0.165 })
  for (const x of [-0.06, 0.06]) b.ball(BLACK, 0.017, { x, y: 0.135, z: -0.147 }, {}, 1)
  b.tube(WHITE, 0.168, 0.05, { y: 0.17 }, { one: 24, bold: true }, 0.166, 18).add(new Batch().ball(WHITE, 1).geometry(), WHITE, { y: 0.2, sx: 0.168, sy: 0.115, sz: 0.172 }, { one: 24, bold: true })
  b.ball(WHITE, 0.022, { y: 0.32 }, { bold: true })
  b.taper(WHITE, 0.23, 0.02, 0.15, 0.2, 0.15, { y: 0.17, z: -0.215, rx: -0.12 }, { one: 25, bold: true })
  for (const [thigh, shin, id] of [[THIGH_L, SHIN_L, LEFT_LEG], [THIGH_R, SHIN_R, RIGHT_LEG]] as const) {
    b.bone = thigh; b.bar(BLACK, 0.095, [0, 0, 0], [0, -LEG[0], 0], { one: id, bold: true }, 0.078)
    b.bone = shin; b.bar(BLACK, 0.078, [0, 0, 0], [0, -LEG[1] + 0.12, 0], { one: id, bold: true }, 0.066)
    b.tube(WHITE, 0.045, 0.1, { y: -LEG[1] + 0.02 }).taper(WHITE, 0.1, 0.085, 0.25, 0.085, 0.15, { y: -LEG[1] - 0.045, z: -0.05 }, { one: true, bold: true }, 0.05)
  }
  for (const [upper, fore, id] of [[UPPER_L, FORE_L, LEFT_ARM], [UPPER_R, FORE_R, RIGHT_ARM]] as const) {
    b.bone = upper; b.bar(WHITE, 0.07, [0, 0, 0], [0, -ARM[0], 0], { one: id, bold: true }, 0.058)
    b.bone = fore; b.bar(WHITE, 0.058, [0, 0, 0], [0, -ARM[1] + 0.05, 0], { one: id, bold: true }, 0.05).ball(WHITE, 0.048, { y: -ARM[1] }, { bold: true })
  }
  // The bag, measured from the middle of its back. It gets thinner as it empties.
  b.bone = BAG; b.taper(BLACK, 0.17, 0.27, 0.36, 0.2, 0.38, { x: 0.1, y: -0.12 }, { bold: true }).box(WHITE, 0.012, 0.09, 0.2, { x: 0.2, y: -0.03, rz: -0.06 })
  b.bone = PAPERS
  for (const [x, z, h] of [[0.1, -0.11, 0.13], [0.09, 0.02, 0.18], [0.11, 0.13, 0.11]] as const) b.tube(WHITE, 0.05, 0.2, { x, y: h - 0.13, z, rx: z * 1.2 }, {}, 0.05, 12)
  return b.geometry()
}

export interface Riding {
  /** Metres along and across. */
  s: number; x: number; speed: number; /** Sideways speed. */ side: number
  /** How full the bag is, from 0 to 1. */
  bag: number
  /** Seconds since he last threw, and since he fell off. */
  thrown: number; fallen: number; /** Seconds the fall lasts, or no end if it is the last. */ fall: number
  time: number; dt: number; calm: boolean; /** Standing still with one foot down. */ waiting?: boolean
}
const v = (x = 0, y = 0, z = 0) => new Vector3(x, y, z), ONE = v(1, 1, 1)
const a = v(), c = v(), d = v(), m = new Matrix4(), n = new Matrix4(), q = new Quaternion(), e = new Euler()
/** Puts a joint at `from` with its bone towards `to`. The front of it faces `front`. */
function hang(out: Matrix4, from: Vector3, to: Vector3, front: Vector3) {
  c.copy(from).sub(to).normalize(); d.copy(front).addScaledVector(c, -front.dot(c)).normalize().negate(); a.crossVectors(c, d)
  return out.makeBasis(a, c, d).setPosition(from)
}

export class Boy {
  readonly rig = new Rig(build(), 17)
  private wheel = 0
  private pedal = 0
  private lean = 0
  private turn = 0
  /** Only the bike. */
  gone = false
  get root() { return this.rig.mesh }

  update(r: Riding) {
    const { bones } = this.rig, ease = (rate: number) => 1 - Math.exp(-r.dt * rate), down = r.fallen < r.fall
    this.wheel -= r.speed * r.dt / (WHEEL * SIZE)
    // He pedals harder to go faster, and freewheels when he slows down.
    if (!down && !r.waiting) this.pedal -= clamp(r.speed - 2.4, 0, 6) * r.dt * 1.7
    this.lean += ((down ? 0 : clamp(r.side / 5, -1, 1)) - this.lean) * ease(12); this.turn += ((down ? 0 : clamp(r.side / 5, -1, 1)) - this.turn) * ease(9)
    const root = this.root
    root.position.set(r.x, 0, -r.s); root.scale.setScalar(SIZE); root.rotation.set(0, -this.turn * 0.42, 0)

    // Falling off: the bike goes down on its side, and he goes over the handlebars and gets up again.
    const up = Number.isFinite(r.fall) ? smooth(r.fall - 0.32, r.fall, r.fallen) : 0, over = down ? smooth(0, 0.42, r.fallen) * (1 - up) : 0
    const hop = down && r.fallen < 0.42 ? Math.sin(r.fallen / 0.42 * Math.PI) : 0
    const tip = r.waiting ? -0.16 : -this.lean * 0.42 - over * 1.42
    const bike = m.compose(v(over * 0.2, over * 0.06, over * 0.15), q.setFromEuler(e.set(0, over * 0.5, tip, 'YXZ')), ONE).clone()
    const bob = r.waiting || down ? 0 : Math.sin(this.pedal * 2) * 0.012
    const boy = down ? n.compose(v(-over * 0.35, hop * 0.55 - over * 0.62 + 0.02, -over * 0.95), q.setFromEuler(e.set(-over * 1.45, over * 0.4, 0, 'YXZ')), ONE).clone() : bike

    const put = (bone: number, base: Matrix4, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, size = ONE) => bones[bone]!.compose(v(x, y, z), q.setFromEuler(e.set(rx, ry, rz, 'YXZ')), size).premultiply(base)
    put(FRAME, bike, 0, 0, 0)
    const steer = -this.lean * 0.3 + (down ? over * 0.7 : 0) + (r.waiting ? 0.35 : 0)
    put(FORK, bike, STEER.x, STEER.y, STEER.z, 0, steer); const front = v(0, WHEEL, -AXLE).sub(STEER).applyEuler(e.set(0, steer, 0)).add(STEER)
    put(FRONT, bike, front.x, front.y, front.z, this.wheel, steer); put(BACK, bike, 0, WHEEL, AXLE, this.wheel); put(CRANK, bike, HUB.x, HUB.y, HUB.z, this.pedal)

    // Low over the handlebars at full speed, and sitting up when slow.
    const fast = clamp((r.speed - 3.5) / 5.5, 0, 1), pitch = down ? lerp(0.5, 0.1, over) : r.waiting ? 0.16 : 0.42 + fast * 0.28, cast = r.thrown < 0.45 && !down ? r.thrown / 0.45 : 1
    const wind = cast < 1 ? Math.sin(cast * Math.PI) : 0, twist = wind * 0.55, hips = v(0, 0.9 + bob + fast * 0.05, 0.2 - fast * 0.05)
    put(BODY, boy, hips.x, hips.y, hips.z, -pitch, twist, 0)
    const body = new Matrix4().compose(hips, new Quaternion().setFromEuler(new Euler(-pitch, twist, 0, 'YXZ')), ONE), at = (x: number, y: number, z: number) => v(x, y, z).applyMatrix4(body)
    const head = at(0, 0.52, -0.01), glance = r.waiting && !r.calm ? Math.sin(r.time * 0.7) * 0.5 : 0
    put(HEAD, boy, head.x, head.y, head.z, down ? -0.3 : -0.12, wind * 0.9 + glance, 0)
    const full = 0.35 + 0.65 * r.bag, bag = at(0.09, 0.1, 0.2); put(BAG, boy, bag.x, bag.y, bag.z, -pitch * 0.35, 0.12, -0.06, v(full, 1, 0.9 + full * 0.1))
    put(PAPERS, boy, bag.x, bag.y + 0.13 - (1 - r.bag) * 0.1, bag.z, -pitch * 0.35, 0.12, -0.06, r.bag > 0 ? v(full, 1, 1) : v(0.001, 0.001, 0.001))

    // Feet on the pedals and the knees follow.
    for (const [side, thigh, shin] of [[-1, THIGH_L, SHIN_L], [1, THIGH_R, SHIN_R]] as const) {
      const turn = this.pedal + (side > 0 ? Math.PI : 0)
      const foot = v(side * 0.1, HUB.y + Math.cos(turn) * TURN + 0.08, HUB.z + Math.sin(turn) * TURN)
      if (r.waiting && side > 0) foot.set(0.3, 0.1, 0.02)
      if (down) foot.lerp(v(side * 0.2, 0.42 + side * 0.1, 0.62 + side * 0.14), over)
      this.reach(thigh, shin, boy, at(side * 0.075, -0.03, 0), foot, LEG, v(side * 0.12, 0.3, -1))
    }
    for (const [side, upper, fore] of [[-1, UPPER_L, FORE_L], [1, UPPER_R, FORE_R]] as const) {
      const grip = v(side * 0.24, 0.985, -0.3).sub(STEER).applyEuler(e.set(0, steer, 0)).add(STEER)
      // A throw is a flick of the left arm: across the chest, then out towards the houses.
      if (side < 0 && cast < 1) grip.lerp(v(lerp(0.12, -0.72, smooth(0.1, 0.45, cast)), 1.24, lerp(-0.3, -0.12, cast)), 1 - smooth(0.6, 1, cast))
      if (down) grip.lerp(v(side * 0.34, 1.5, -0.42), over)
      this.reach(upper, fore, boy, at(side * 0.185, 0.41, 0), grip, ARM, v(side * 0.7, -0.6, 0.6))
    }
    if (this.gone) for (const b of bones.slice(BODY)) b.makeScale(0, 0, 0)
  }
  /** Bends a limb so that its end is at `to`. `way` is where the elbow or the knee points. */
  private reach(upper: number, lower: number, base: Matrix4, from: Vector3, to: Vector3, [long, short]: readonly [number, number], way: Vector3) {
    const line = to.clone().sub(from), l = clamp(line.length(), 0.05, long + short - 0.004); line.normalize()
    const along = (long * long - short * short + l * l) / (2 * l), out = Math.sqrt(Math.max(0, long * long - along * along)), pole = way.clone().addScaledVector(line, -way.dot(line)).normalize()
    const joint = from.clone().addScaledVector(line, along).addScaledVector(pole, out), end = from.clone().addScaledVector(line, l), front = v(0, 0.2, -1)
    hang(this.rig.bones[upper]!, from, joint, front).premultiply(base); hang(this.rig.bones[lower]!, joint, end, front).premultiply(base)
  }
}
