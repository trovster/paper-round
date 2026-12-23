import { BoxGeometry, BufferAttribute, BufferGeometry, ConeGeometry, CylinderGeometry, Euler, IcosahedronGeometry, Matrix4, Mesh, Quaternion, ShaderMaterial, Shape, ShapeGeometry, TorusGeometry, Vector2, Vector3 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Everything is drawn twice. First each point is given a mark: whether it is black, which face it belongs to, and how much light
// that face gets. Then Stage draws a line wherever the face changes. So a shape says only what it is, and never how it is outlined.

export const WHITE = 0
export const BLACK = 1
export type Ink = typeof WHITE | typeof BLACK
export interface Place { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number; sx?: number; sy?: number; sz?: number }
/** `one` joins every face of a shape, so that only its outline is drawn. A number joins it to other shapes with the same number. */
export interface Look { one?: boolean | number; /** A heavier line. */ bold?: boolean }

const BOX = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
const store = new Map<string, BufferGeometry>()
const cached = (key: string, make: () => BufferGeometry) => { let g = store.get(key); if (!g) store.set(key, g = make()); return g }
const matrix = (p: Place) => new Matrix4().compose(new Vector3(p.x ?? 0, p.y ?? 0, p.z ?? 0), new Quaternion().setFromEuler(new Euler(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0, 'YXZ')), new Vector3(p.sx ?? 1, p.sy ?? 1, p.sz ?? 1))

/** Every face gets its own number, so that no two that touch look the same. 1 is for shadows, and 2 to 99 are for joining shapes by hand. */
let faces = 100
const next = () => { faces = faces >= 65535 ? 100 : faces + 1; return faces }

/** Collects shapes and merges them, so that a whole house costs one draw call. Metres, with `y` at the bottom of a shape. */
export class Batch {
  private parts: BufferGeometry[] = []
  offset?: Place
  /** The bone that shapes are added to, for something that bends. */
  bone = 0
  /** Turns white into black and black into white, for the houses that don't take the paper. */
  negative = false
  look: Look = {}

  add(source: BufferGeometry, ink: Ink, place: Place = {}, look: Look = this.look) {
    const g = source.index ? source.toNonIndexed() : source.clone()
    for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name)
    g.applyMatrix4(matrix(place)); if (this.offset) g.applyMatrix4(matrix(this.offset))
    g.computeVertexNormals()
    const n = g.attributes.position!.count, mark = new Uint8Array(n * 4), bone = new Float32Array(n), normal = g.attributes.normal!, known = new Map<string, number>()
    const flags = ((ink === BLACK) !== this.negative ? 128 : 0) + (look.bold ? 64 : 0), whole = typeof look.one === 'number' ? look.one : look.one ? next() : 0
    for (let i = 0; i < n; i++) {
      const x = normal.getX(i), y = normal.getY(i), z = normal.getZ(i), key = `${Math.round(x * 20)},${Math.round(y * 20)},${Math.round(z * 20)}`
      let id = whole || known.get(key)
      if (!id) known.set(key, id = next())
      mark.set([flags, id >> 8, id & 255, Math.round(255 * Math.min(1, Math.max(0, 0.42 - 0.42 * y - 0.18 * x + 0.24 * z)))], i * 4)
      bone[i] = this.bone
    }
    g.deleteAttribute('normal')
    g.setAttribute('mark', new BufferAttribute(mark, 4, true)); g.setAttribute('bone', new BufferAttribute(bone, 1))
    this.parts.push(g)
    return this
  }
  /** Thin black boxes are strokes of a pen, so their edges aren't drawn. */
  box(ink: Ink, w: number, h: number, d: number, place: Place = {}, look: Look = ink === BLACK && Math.min(w, h, d) < 0.06 ? { ...this.look, one: true } : this.look) { return this.add(BOX, ink, { ...place, sx: w, sy: h, sz: d }, look) }
  /** A box whose top is smaller than its bottom. `shift` moves the top along z. */
  taper(ink: Ink, w: number, h: number, d: number, tw: number, td: number, place: Place = {}, look?: Look, shift = 0) {
    const g = BOX.clone(), p = g.attributes.position!
    for (let i = 0; i < p.count; i++) { const top = p.getY(i) > 0.5; p.setXYZ(i, p.getX(i) * (top ? tw : w), p.getY(i) * h, p.getZ(i) * (top ? td : d) + (top ? shift : 0)) }
    return this.add(g, ink, place, look)
  }
  /** A round side is one face, whatever it is made of. */
  tube(ink: Ink, r: number, h: number, place: Place = {}, look: Look = this.look, top = r, sides = 14) {
    const one = look.one || next()
    this.add(cached(`t${r},${top},${h},${sides}`, () => new CylinderGeometry(top, r, h, sides, 1, true).translate(0, h / 2, 0)), ink, place, { ...look, one })
    for (const [y, size, turn] of [[h, top, -1], [0, r, 1]] as const) if (size > 0.001) this.add(cached(`d${size},${sides},${turn}`, () => new ShapeGeometry(circle(size, sides)).rotateX(turn * Math.PI / 2)), ink, compose(place, y), { ...look, one: look.one || true })
    return this
  }
  cone(ink: Ink, r: number, h: number, place: Place = {}, sides = 14) { return this.add(cached(`k${r},${h},${sides}`, () => new ConeGeometry(r, h, sides).translate(0, h / 2, 0)), ink, place, { ...this.look, one: true }) }
  ball(ink: Ink, r: number, place: Place = {}, look: Look = this.look, detail = r > 0.55 ? 4 : r > 0.25 ? 3 : r > 0.1 ? 2 : 1) { return this.add(cached(`b${detail}`, () => new IcosahedronGeometry(1, detail)), ink, { ...place, sx: r * (place.sx ?? 1), sy: r * (place.sy ?? 1), sz: r * (place.sz ?? 1) }, { ...look, one: look.one || true }) }
  ring(ink: Ink, r: number, thick: number, place: Place = {}, look: Look = this.look, arc = Math.PI * 2) { return this.add(cached(`r${r},${thick},${arc}`, () => new TorusGeometry(r, thick, 8, 28, arc)), ink, place, { ...look, one: look.one || true }) }
  /** A round bar between two points, with round ends. */
  bar(ink: Ink, r: number, a: Vec, b: Vec, look: Look = this.look, end = r) {
    const from = new Vector3(...a), way = new Vector3(...b).sub(from), long = way.length(), one = look.one || next(), g = new CylinderGeometry(end, r, long, r > 0.03 ? 10 : 5, 1, true).translate(0, long / 2, 0)
    g.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), way.normalize())).translate(...a)
    this.add(g, ink, {}, { ...look, one })
    if (r > 0.03) this.ball(ink, r, { x: a[0], y: a[1], z: a[2] }, { ...look, one }).ball(ink, end, { x: b[0], y: b[1], z: b[2] }, { ...look, one })
    return this
  }
  /** A flat shape lying on the ground, as [x, z] corners. */
  poly(ink: Ink, corners: readonly (readonly [number, number])[], y = 0.005, place: Place = {}, look?: Look) {
    const shape = new Shape(); corners.forEach(([x, z], i) => i ? shape.lineTo(x, -z) : shape.moveTo(x, -z))
    return this.add(new ShapeGeometry(shape).rotateX(-Math.PI / 2), ink, { ...place, y: y + (place.y ?? 0) }, look)
  }
  /** A flat rectangle on the ground, by its edges. */
  flat(ink: Ink, x0: number, x1: number, z0: number, z1: number, y = 0.005) { return this.poly(ink, [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], y) }
  /** A line on the ground. It is drawn as thin as any other line, however thin it is here. */
  line(points: readonly (readonly [number, number])[], y = 0.015, wide = 0.03) {
    for (let i = 1; i < points.length; i++) {
      const [x0, z0] = points[i - 1]!, [x1, z1] = points[i]!, l = Math.hypot(x1 - x0, z1 - z0), nx = -(z1 - z0) / l * wide / 2, nz = (x1 - x0) / l * wide / 2
      this.poly(BLACK, [[x0 + nx, z0 + nz], [x0 - nx, z0 - nz], [x1 - nx, z1 - nz], [x1 + nx, z1 + nz]], y)
    }
    return this
  }
  /** A pitched roof with its ridge along z, `w` across, `h` high and `d` long. */
  gable(ink: Ink, w: number, h: number, d: number, place: Place = {}, look?: Look) {
    const x = w / 2, z = d / 2, g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array([
      x, 0, z, x, 0, -z, 0, h, -z, x, 0, z, 0, h, -z, 0, h, z, -x, 0, -z, -x, 0, z, 0, h, z, -x, 0, -z, 0, h, z, 0, h, -z,
      -x, 0, z, x, 0, z, 0, h, z, x, 0, -z, -x, 0, -z, 0, h, -z,
    ]), 3))
    return this.add(g, ink, place, look)
  }
  geometry() { const g = mergeGeometries(this.parts); this.parts.forEach(p => p.dispose()); this.parts = []; return g }
}
export type Vec = readonly [number, number, number]
const circle = (r: number, sides: number) => new Shape(Array.from({ length: sides }, (_, i) => new Vector2(Math.cos(i / sides * Math.PI * 2) * r, Math.sin(i / sides * Math.PI * 2) * r)))
/** A place moved up along its own y axis. */
function compose(p: Place, y: number): Place { if (!y) return p; const v = new Vector3(0, y * (p.sy ?? 1), 0).applyEuler(new Euler(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0, 'YXZ')); return { ...p, x: (p.x ?? 0) + v.x, y: (p.y ?? 0) + v.y, z: (p.z ?? 0) + v.z } }

const VERTEX = `
  attribute vec4 mark; attribute float bone; flat varying vec4 vMark;
  #ifdef BONES
    uniform mat4 bones[BONES];
  #endif
  #ifdef SHADOW
    uniform vec2 slant; varying float high;
  #endif
  void main() {
    vMark = mark;
    vec4 p = vec4(position, 1.0);
    #ifdef BONES
      p = bones[int(bone)] * p;
    #endif
    #ifdef USE_INSTANCING
      p = instanceMatrix * p;
    #endif
    p = modelMatrix * p;
    #ifdef SHADOW
      high = p.y; p.xz += slant * max(0.0, p.y); p.y = 0.03;
    #endif
    gl_Position = projectionMatrix * viewMatrix * p;
  }`
/** The mark goes straight into a texture, so it is never blended or smoothed. */
const DRAW = 'flat varying vec4 vMark; void main() { gl_FragColor = vMark; }'
/** Whatever is painted on the ground has no shadow. */
const SHADE = 'varying float high; void main() { if (high < 0.022) discard; gl_FragColor = vec4(128.0 / 255.0, 0.0, 1.0 / 255.0, 0.0); }'
const material = (shadow: boolean, bones: number, slant = new Vector2()) => new ShaderMaterial({
  vertexShader: VERTEX, fragmentShader: shadow ? SHADE : DRAW, toneMapped: false, side: 2,
  defines: { ...(shadow && { SHADOW: '' }), ...(bones && { BONES: bones }) },
  uniforms: { ...(shadow && { slant: { value: slant } }), ...(bones && { bones: { value: Array.from({ length: bones }, () => new Matrix4()) } }) },
})
/** Which way shadows fall: along the street, and a little towards the road. A paper's shadow is straight below it, to show where it is. */
const SLANT = new Vector2(0.16, -0.42), BELOW = new Vector2()
const solid = material(false, 0), shade = material(true, 0, SLANT), below = material(true, 0, BELOW)
export { solid as inkMaterial }

/** A thing and its flat black shadow. */
export function print(g: BufferGeometry, shadow: boolean | 'below' = true, cast = g) {
  const m = new Mesh(g, solid)
  if (shadow) m.add(new Mesh(cast, shadow === 'below' ? below : shade))
  return m
}
const CAMERA = new Vector3(1, 1, 1), LIGHT = new Vector3(-SLANT.x, 1, -SLANT.y)
/** The camera never turns, so half of anything that doesn't turn either can never be seen, and half of it adds nothing to its shadow. */
export function still(g: BufferGeometry): { seen: BufferGeometry; cast: BufferGeometry } {
  const p = g.attributes.position!, a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3()
  const facing = (way: Vector3, above: number) => {
    const keep: number[] = [], out = new BufferGeometry()
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2)
      if (Math.max(a.y, b.y, c.y) > above && n.crossVectors(b.clone().sub(a), c.clone().sub(a)).dot(way) > 1e-9) keep.push(i, i + 1, i + 2)
    }
    for (const [name, values] of Object.entries(g.attributes)) out.setAttribute(name, values)
    return out.setIndex(keep)
  }
  return { seen: facing(CAMERA, -Infinity), cast: facing(LIGHT, 0.022) }
}

/** Something that bends. All of its bones are moved in one draw call. */
export class Rig {
  readonly mesh: Mesh
  readonly bones: Matrix4[]
  constructor(g: BufferGeometry, count: number) {
    const m = material(false, count), s = material(true, count, SLANT)
    this.bones = m.uniforms.bones!.value; s.uniforms.bones = m.uniforms.bones!
    this.mesh = new Mesh(g, m); const shadow = new Mesh(g, s); this.mesh.add(shadow)
    this.mesh.frustumCulled = shadow.frustumCulled = false
  }
}
