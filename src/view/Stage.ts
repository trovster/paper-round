import { DepthTexture, Mesh, NearestFilter, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, UnsignedByteType, UnsignedIntType, Vector2, Vector3, WebGLRenderTarget, WebGLRenderer } from 'three'
import { clamp } from '../sim/Noise.ts'

export const PAPER = '#f4f4f4'
/** The true isometric angle: the street runs up to the right, and the houses are up to the left. */
const VIEW = new Vector3(1, 1, 1).normalize()
const RIGHT = new Vector3(1, 0, -1).normalize(), UP = new Vector3().crossVectors(VIEW, RIGHT).normalize()
const REACH = 3

/** Draws the street, then prints it: a line wherever one face meets another, and solid black. */
export class Stage {
  readonly renderer: WebGLRenderer
  readonly scene = new Scene()
  readonly camera = new OrthographicCamera(-1, 1, 1, -1, 1, 400)
  width = 1
  height = 1
  /** CSS pixels in a metre. */
  scale = 40
  private ratio: number
  private marks = target(1, 1)
  private flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private plate = new Scene()
  private press: ShaderMaterial
  private slow = { time: 0, frames: 0 }

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: false, depth: false, powerPreference: 'high-performance' })
    // Lines are smoothed from the points around them, so there have to be enough: never fewer than two to a pixel.
    this.ratio = clamp(devicePixelRatio, 2, 3)
    this.renderer.setClearColor(0, 0); this.renderer.autoClear = false; this.renderer.info.autoReset = false
    this.press = new ShaderMaterial({
      depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { marks: { value: null }, thin: { value: new Vector2() }, bold: { value: new Vector2() }, edge: { value: new Vector2() }, total: { value: 1 }, reach: { value: 2 }, dots: { value: 0 } },
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 1.0, 1.0); }',
      fragmentShader: `
        uniform sampler2D marks; uniform vec2 thin, bold, edge; uniform float total, reach, dots;
        const vec3 PAPER = vec3(244.0 / 255.0), INK = vec3(17.0 / 255.0);
        void main() {
          ivec2 at = ivec2(gl_FragCoord.xy), last = textureSize(marks, 0) - 1;
          vec4 here = texelFetch(marks, at, 0);
          float black = step(0.45, here.r), heavy = step(0.2, mod(here.r, 0.5)), whites = 0.0, blacks = 0.0;
          for (int y = -${REACH}; y <= ${REACH}; y++) for (int x = -${REACH}; x <= ${REACH}; x++) {
            float w = clamp(reach + 0.5 - length(vec2(x, y)), 0.0, 1.0);
            if (w <= 0.0) continue;
            vec4 there = texelFetch(marks, clamp(at + ivec2(x, y), ivec2(0), last), 0);
            if (there.gb == here.gb) continue;
            float b = step(0.45, there.r);
            blacks += w * b; whites += w * (1.0 - b); heavy = max(heavy, step(0.2, mod(there.r, 0.5)));
          }
          vec2 line = mix(thin, bold, heavy);
          whites /= total; blacks /= total;
          // On white: a line where it meets more white, and black spreading in very slightly from anything black. On black: a white line where it meets more black.
          float ink = black > 0.5 ? 1.0 - smoothstep(thin.x, thin.y, blacks) : max(smoothstep(line.x, line.y, whites), smoothstep(edge.x, edge.y, blacks));
          if (dots > 0.0 && black < 0.5) {
            // A photograph: the darker the side, the bigger the dots.
            vec2 cell = mat2(0.7071, 0.7071, -0.7071, 0.7071) * gl_FragCoord.xy / dots; float size = sqrt(here.a) * 0.72;
            ink = max(ink, 1.0 - smoothstep(size - 0.12, size + 0.12, length(fract(cell) - 0.5) + step(here.a, 0.02)));
          }
          gl_FragColor = vec4(mix(PAPER, INK, ink), 1.0);
        }`,
    })
    const quad = new Mesh(new PlaneGeometry(2, 2), this.press); quad.frustumCulled = false; this.plate.add(quad)
  }

  resize(width: number, height: number) {
    this.width = width; this.height = height
    this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(width, height, false)
    const { x, y } = this.renderer.getDrawingBufferSize(new Vector2()); this.marks.setSize(x, y)
    // The same share of the picture on every screen: a phone shows less of the street, and not a smaller one.
    this.scale = 17 + 0.036 * Math.min(width, height * 1.4, 1700)
  }

  /** Points the camera so that a place on the ground is at `u` across and `v` down the picture, from 0 to 1. */
  look(x: number, s: number, u: number, v: number, zoom = 1, width = this.width, height = this.height, ratio = this.ratio) {
    const { camera } = this, k = this.scale * zoom, w = width / k, h = height / k, step = 1 / (k * ratio), at = new Vector3(x, 0, -s)
    // Only ever move by whole dots, so that the street is printed the same way in every frame and never shimmers.
    const right = Math.round((at.dot(RIGHT) + (0.5 - u) * w) / step) * step, up = Math.round((at.dot(UP) + (v - 0.5) * h) / step) * step
    camera.left = -w / 2; camera.right = w / 2; camera.top = h / 2; camera.bottom = -h / 2; camera.updateProjectionMatrix()
    // The street is flat, so slide along the ground to that place, then step back.
    const ground = new Vector3().addScaledVector(RIGHT, right).addScaledVector(UP, up); ground.addScaledVector(VIEW, -ground.y / VIEW.y)
    camera.position.copy(ground).addScaledVector(VIEW, 200); camera.lookAt(ground); camera.updateMatrixWorld()
  }
  /** Where a place in the world is, in CSS pixels. */
  project(x: number, y: number, s: number) { const p = new Vector3(x, y, -s).project(this.camera); return { x: (p.x + 1) / 2 * this.width, y: (1 - p.y) / 2 * this.height } }

  render() { this.renderer.info.reset(); this.print(this.marks, null, clamp(this.scale * 0.034, 1.15, 2.4) * this.ratio, 0) }
  private print(marks: WebGLRenderTarget, to: WebGLRenderTarget | null, line: number, dots: number) {
    const r = this.renderer, u = this.press.uniforms, half = Math.min(line / 2, REACH - 1), reach = Math.min(REACH, half * 1.3 + 0.9)
    const { total, share } = measure(reach)
    const pair = (d: number, v: Vector2) => v.set(share(d + 0.55), share(Math.max(0, d - 0.55)))
    pair(half, u.thin!.value); pair(Math.min(half * 1.18, reach - 0.6), u.bold!.value); pair(Math.max(0.5, half * 0.4), u.edge!.value)
    u.total!.value = total; u.reach!.value = reach; u.dots!.value = dots; u.marks!.value = marks.texture
    r.setRenderTarget(marks); r.clear(); r.render(this.scene, this.camera)
    r.setRenderTarget(to); r.render(this.plate, this.flat); r.setRenderTarget(null)
  }

  /** Takes a photograph, printed in dots, and keeps it on the graphics card until it is developed. */
  photograph(x: number, s: number, into?: WebGLRenderTarget) {
    const w = 960, h = 640, shot = into ?? target(w, h), marks = target(w, h)
    this.look(x, s, 0.5, 0.62, 62 / this.scale, w / 2, h / 2, 2); this.print(marks, shot, 3.2, 7); marks.dispose()
    return shot
  }
  develop(shot: WebGLRenderTarget, canvas: HTMLCanvasElement) {
    const { width: w, height: h } = shot, bytes = new Uint8Array(w * h * 4), row = w * 4
    this.renderer.readRenderTargetPixels(shot, 0, 0, w, h, bytes)
    const image = new ImageData(w, h); for (let y = 0; y < h; y++) image.data.set(bytes.subarray((h - 1 - y) * row, (h - y) * row), y * row)
    canvas.width = w; canvas.height = h; canvas.getContext('2d')!.putImageData(image, 0, 0)
  }

  /** Draws fewer pixels if this device can't keep up. */
  pace(ms: number) {
    if (ms > 200) return
    this.slow.time += ms; this.slow.frames++
    if (this.slow.time < 2500) return
    const average = this.slow.time / this.slow.frames
    this.slow = { time: 0, frames: 0 }
    if (average > 21 && this.ratio > 1.25) { this.ratio = Math.max(1.25, this.ratio - 0.35); this.resize(this.width, this.height) }
  }
  dispose() { this.marks.dispose(); this.renderer.dispose() }
}

const target = (w: number, h: number) => new WebGLRenderTarget(w, h, { type: UnsignedByteType, minFilter: NearestFilter, magFilter: NearestFilter, depthTexture: new DepthTexture(w, h, UnsignedIntType) })

/** How much of a circle of points is over an edge that is `d` points away: that is how the shader knows how far off a line is. */
const measured = new Map<number, { total: number; share: (d: number) => number }>()
function measure(reach: number) {
  let m = measured.get(reach)
  if (m) return m
  const points: [number, number][] = []; let total = 0
  for (let y = -REACH; y <= REACH; y++) for (let x = -REACH; x <= REACH; x++) { const w = clamp(reach + 0.5 - Math.hypot(x, y), 0, 1); if (w) { points.push([x, w]); total += w } }
  m = { total, share: d => points.reduce((sum, [x, w]) => sum + w * clamp(x - d + 0.5, 0, 1), 0) / total }
  measured.set(reach, m)
  return m
}
