import { BoxGeometry, BufferGeometry, Group, InstancedMesh, Matrix4, Mesh, OctahedronGeometry, Quaternion, Vector3 } from 'three'
import type { Paper } from '../sim/Round.ts'
import { WALL } from '../sim/Street.ts'
import { BLACK, Batch, WHITE, inkMaterial, print } from './Ink.ts'
import type { Ink } from './Ink.ts'
import { paper } from './Things.ts'

const MOST = 90
interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; t: number; long: number; wide: number; fall: number; spin: number; /** Whether it is a stroke that points the way it is going. */ stroke: boolean }
const m = new Matrix4(), q = new Quaternion(), at = new Vector3(), size = new Vector3(), way = new Vector3(), FORWARD = new Vector3(0, 0, 1), AXIS = new Vector3(0.6, 0.64, 0.48)

class Bits {
  readonly mesh: InstancedMesh
  private bits: Bit[] = []
  constructor(g: BufferGeometry, ink: Ink) {
    this.mesh = new InstancedMesh(new Batch().add(g, ink, {}, { one: true }).geometry(), inkMaterial, MOST); this.mesh.frustumCulled = false; this.mesh.count = 0
  }
  add(b: Partial<Bit> & { x: number; y: number; z: number }) { if (this.bits.length < MOST) this.bits.push({ vx: 0, vy: 0, vz: 0, life: 0.4, t: 0, long: 0.2, wide: 0.05, fall: 0, spin: 0, stroke: false, ...b }) }
  clear() { this.bits = []; this.mesh.count = 0 }
  update(dt: number) {
    this.bits = this.bits.filter(b => (b.t += dt) < b.life)
    this.bits.forEach((b, i) => {
      b.vy -= b.fall * dt; b.x += b.vx * dt; b.y = Math.max(0.05, b.y + b.vy * dt); b.z += b.vz * dt
      const left = 1 - b.t / b.life, thin = Math.min(1, left * 2.5)
      if (b.stroke) q.setFromUnitVectors(FORWARD, way.set(b.vx, b.vy, b.vz).normalize()); else q.setFromAxisAngle(AXIS, b.spin * b.t + i)
      this.mesh.setMatrixAt(i, m.compose(at.set(b.x, b.y, b.z), q, size.set(b.wide * thin, b.wide * thin, b.long * (b.stroke ? Math.max(0.1, left) : thin))))
    })
    this.mesh.count = this.bits.length; this.mesh.instanceMatrix.needsUpdate = true
  }
}

/** Papers in the air and where they landed, glass, leaves, and the little lines around a thud. */
export class Effects {
  readonly root = new Group()
  private strokes = new Bits(new BoxGeometry(1, 1, 1), BLACK)
  private shards = new Bits(new OctahedronGeometry(1), WHITE)
  private leaves = new Bits(new OctahedronGeometry(1), BLACK)
  private rolled = paper()
  private flying = new Map<Paper, Mesh>()
  private landed: Mesh[] = []
  private mark: Mesh
  private spot: Mesh

  constructor() {
    this.mark = print(new Batch().add(new Batch().ring(BLACK, 0.34, 0.03, { rx: Math.PI / 2, sz: 0.2 }).geometry(), BLACK, {}, { one: true }).geometry(), false)
    this.spot = print(new Batch().tube(BLACK, 0.2, 0.02, {}, { one: true }).geometry(), false)
    this.root.add(this.strokes.mesh, this.shards.mesh, this.leaves.mesh, this.mark, this.spot); this.aim()
  }
  clear() { for (const m of [...this.flying.values(), ...this.landed]) this.root.remove(m); this.flying.clear(); this.landed = []; for (const b of [this.strokes, this.shards, this.leaves]) b.clear(); this.aim() }

  /** Where a throw would land, and whether that would do. */
  aim(x?: number, s = 0, good = false) {
    this.mark.visible = x !== undefined; this.spot.visible = x !== undefined && good
    if (x !== undefined) { const y = x < -4.8 ? 0.14 : 0.05, at = Math.max(x, WALL + 0.45); this.mark.position.set(at, y, -s); this.spot.position.copy(this.mark.position) }
  }
  /** Moves the papers in the air. `ahead` is how far we are into the next tick, in seconds. */
  papers(flying: Paper[], ahead: number) {
    for (const p of flying) {
      let mesh = this.flying.get(p)
      if (!mesh) { this.flying.set(p, mesh = print(this.rolled, 'below')); mesh.scale.setScalar(1.25); this.root.add(mesh) }
      mesh.position.set(p.x + p.vx * ahead, Math.max(0.1, p.h + p.vh * ahead), -(p.s + p.vs * ahead)); mesh.rotation.set(p.t * 13, 0.4, Math.PI / 2 - 0.3, 'YXZ')
    }
  }
  /** A paper has stopped. Sticking out of a letterbox, lying where it fell, or gone. */
  land(p: Paper, how: 'door' | 'lie' | 'gone') {
    const mesh = this.flying.get(p)
    if (!mesh) return
    this.flying.delete(p)
    if (how === 'gone') { this.root.remove(mesh); return }
    if (how === 'door') { mesh.position.set(WALL + 0.17, 1.02, -p.s); mesh.rotation.set(0, 0, Math.PI / 2 - 0.12); mesh.scale.set(0.8, 1.25, 1.25) }
    else { mesh.position.set(Math.max(p.x, WALL + 0.5), p.x < -4.8 && p.h <= 1 ? 0.2 : 0.1, -p.s); mesh.rotation.set(Math.PI / 2, 0, 0.5 + p.s % 1.4) }
    this.landed.push(mesh); if (this.landed.length > 40) this.root.remove(this.landed.shift()!)
  }
  /** Lines bursting out of a place, as in a comic. */
  burst(x: number, y: number, s: number, count = 7, strength = 1) {
    for (let i = 0; i < count; i++) { const t = (i + 0.5) / count * Math.PI * 2, c = Math.cos(t), d = Math.sin(t); this.strokes.add({ x: x + (c - d) * 0.24 * strength, y: y + 0.12, z: -s - (c + d) * 0.24 * strength, vx: (c - d) * 2.1 * strength, vy: 0.9, vz: -(c + d) * 2.1 * strength, life: 0.26 + strength * 0.05, long: 0.34 * strength, wide: 0.055, stroke: true }) }
  }
  glass(s: number) { for (let i = 0; i < 22; i++) this.shards.add({ x: WALL + 0.8, y: 0.9 + Math.random() * 1.3, z: -s + (Math.random() - 0.5) * 2, vx: 1 + Math.random() * 3.2, vy: Math.random() * 3, vz: (Math.random() - 0.5) * 3, fall: 9.8, life: 0.8 + Math.random() * 0.5, long: 0.05 + Math.random() * 0.13, wide: 0.06 + Math.random() * 0.06, spin: 6 + Math.random() * 9 }) }
  rustle(x: number, y: number, s: number, count = 9) { for (let i = 0; i < count; i++) this.leaves.add({ x, y: y + Math.random() * 0.3, z: -s + (Math.random() - 0.5) * 0.6, vx: (Math.random() - 0.4) * 2, vy: 1.4 + Math.random() * 1.6, vz: (Math.random() - 0.5) * 2, fall: 6, life: 0.6 + Math.random() * 0.4, long: 0.09, wide: 0.05, spin: 8 }) }
  /** Leaves and pencil lines that show which way the wind is going, and how hard. Call it every frame. */
  blow(wind: number, s: number, dt: number) {
    if (Math.abs(wind) < 0.12 || Math.random() > dt * (10 + 26 * Math.abs(wind))) return
    const x = -5 + Math.random() * 12, z = -(s - 6 + Math.random() * 24), v = -(wind * 9 + Math.sign(wind) * 2)
    if (Math.random() < 0.62) this.leaves.add({ x, y: 0.3 + Math.random() * 1.6, z, vx: (Math.random() - 0.5) * 1.2, vy: (Math.random() - 0.5) * 0.8, vz: v, life: 1.3, long: 0.12, wide: 0.055, spin: 9 })
    else this.strokes.add({ x, y: 0.8 + Math.random() * 1.6, z, vz: v * 1.5, vy: 0.01, life: 0.5, long: 1.5 * Math.abs(wind) + 0.3, wide: 0.02, stroke: true })
  }
  update(dt: number) { for (const b of [this.strokes, this.shards, this.leaves]) b.update(dt) }
}
