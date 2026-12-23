import { Group, Mesh } from 'three'
import { hash, mulberry32 } from '../sim/Noise.ts'
import { BAY, HEDGE, HOUSES, PAIR, PAVEMENT, STEP, WALL } from '../sim/Street.ts'
import type { House } from '../sim/Street.ts'
import { BLACK, Batch, WHITE, print, still } from './Ink.ts'
import type { Ink } from './Ink.ts'

// The street runs along -z, so somewhere `s` metres up it is at z = -s.
const DEEP = 6.4, EAVES = 4.9, RIDGE = 2.2
/** A panel on the front of something, facing the road: along the street, up, and how far out. */
const panel = (b: Batch, ink: Ink, s0: number, s1: number, y0: number, y1: number, x: number, thick = 0.05) => b.box(ink, thick, y1 - y0, s1 - s0, { x: x + thick / 2, y: y0, z: -(s0 + s1) / 2 })
/** The same on a wall that faces down the street. */
const side = (b: Batch, ink: Ink, x0: number, x1: number, y0: number, y1: number, s: number, thick = 0.05) => b.box(ink, x1 - x0, y1 - y0, thick, { x: (x0 + x1) / 2, y: y0, z: -s + thick / 2 })
/** A window: a white frame, and black glass behind white bars. */
function window(b: Batch, s0: number, s1: number, y0: number, y1: number, x: number, across: number, up: number) {
  panel(b, WHITE, s0, s1, y0, y1, x, 0.06)
  const w = (s1 - s0 - 0.12) / across, h = (y1 - y0 - 0.12) / up
  for (let i = 0; i < across; i++) for (let j = 0; j < up; j++) panel(b, BLACK, s0 + 0.06 + i * w + 0.045, s0 + 0.06 + (i + 1) * w - 0.045, y0 + 0.06 + j * h + 0.045, y0 + 0.06 + (j + 1) * h - 0.045, x + 0.05, 0.03)
  b.box(WHITE, 0.16, 0.07, s1 - s0 + 0.16, { x: x + 0.08, y: y0 - 0.07, z: -(s0 + s1) / 2 })
}

/** One half of a pair, white if they take the paper and black if they don't. */
function house(h: House, i: number, black: boolean) {
  const b = new Batch(), mid = (h.from + h.to) / 2, long = h.to - h.from, z = -mid, pick = (n: number) => hash(i, n, 77), outer = h.side > 0 ? h.from : h.to
  b.negative = black
  b.box(WHITE, DEEP, EAVES, long, { x: WALL - DEEP / 2, z })
  // The roof, with the ridge along the street, gutters, and a few loose-looking tiles.
  b.gable(WHITE, DEEP + 0.9, RIDGE, long + (h.side > 0 ? 0.25 : 0.25), { x: WALL - DEEP / 2, y: EAVES, z: z + h.side * 0.12 })
  b.box(BLACK, 0.16, 0.14, long, { x: WALL + 0.4, y: EAVES - 0.1, z })
  const slope = Math.atan2(RIDGE, (DEEP + 0.9) / 2), tile = mulberry32(i * 31 + 5)
  for (let n = 0; n < 9; n++) {
    const down = 0.14 + tile() * 0.7, s = h.from + 0.7 + tile() * (long - 1.4), x = WALL + 0.45 - (1 - down) * (DEEP + 0.9) / 2, y = EAVES + (1 - down) * RIDGE, wide = 0.28 + tile() * 0.3
    for (const [ds, dx] of [[0, 0], [wide * 0.8, 0.34]] as const) b.box(BLACK, 0.03, 0.02, wide, { x: x + dx, y: y - dx * Math.tan(slope) + 0.02, z: -(s + ds), rz: -slope })
  }
  // The chimney stands on the shared wall.
  if (h.side > 0) { const x = WALL - DEEP / 2 + 0.2; b.box(WHITE, 0.8, 1.5, 1.1, { x, y: EAVES + RIDGE - 0.6, z: -h.to + 0.55 }).box(WHITE, 0.95, 0.14, 1.25, { x, y: EAVES + RIDGE + 0.8, z: -h.to + 0.55 }); for (const d of [0.3, 0.8]) b.tube(BLACK, 0.13, 0.35, { x, y: EAVES + RIDGE + 0.94, z: -h.to + d }, {}, 0.1) }

  // The front door: black, with a white letterbox to aim for, a step in front and a little roof above.
  const d = h.door
  panel(b, WHITE, d - 0.62, d + 0.62, 0, 2.3, WALL, 0.06); panel(b, BLACK, d - 0.5, d + 0.5, 0.08, 2.18, WALL + 0.05)
  panel(b, WHITE, d - 0.24, d + 0.24, 0.94, 1.08, WALL + 0.09, 0.04); b.ball(WHITE, 0.055, { x: WALL + 0.12, y: 1.1, z: -(d + h.side * 0.38) })
  if (pick(1) < 0.5) for (const o of [-0.2, 0.2]) panel(b, WHITE, d + o - 0.13, d + o + 0.13, 1.4, 1.95, WALL + 0.09, 0.02)
  else for (let n = 0; n < 3; n++) panel(b, WHITE, d - 0.3 + n * 0.22, d - 0.3 + n * 0.22 + 0.14, 1.72, 1.98, WALL + 0.09, 0.02)
  if (pick(2) < 0.6) { b.box(BLACK, 0.62, 0.1, 1.7, { x: WALL + 0.31, y: 2.5, z: -d }); for (const o of [-0.72, 0.72]) b.bar(WHITE, 0.03, [WALL + 0.05, 2.12, -d + o], [WALL + 0.5, 2.5, -d + o]) }
  else b.add(new Batch().gable(WHITE, 1.8, 0.5, 0.65).geometry(), WHITE, { x: WALL + 0.33, y: 2.42, z: -d, ry: Math.PI / 2 })
  b.box(WHITE, STEP.x - WALL, 0.1, STEP.half * 2, { x: (WALL + STEP.x) / 2, z: -d }).box(BLACK, 0.5, 0.02, 0.9, { x: WALL + 0.42, y: 0.1, z: -d })

  // The bay window, which breaks, and the ones upstairs, which don't.
  const w = h.window, out = 0.62
  b.box(WHITE, out, 2.55, BAY * 2, { x: WALL + out / 2, z: -w }).taper(WHITE, out + 0.16, 0.36, BAY * 2 + 0.3, 0.3, 2.2, { x: WALL + out / 2 + 0.04, y: 2.55, z: -w })
  window(b, w - BAY + 0.1, w + BAY - 0.1, 0.72, 2.36, WALL + out, 3, pick(3) < 0.5 ? 2 : 1); side(b, BLACK, WALL + 0.12, WALL + out - 0.12, 0.85, 2.28, w - BAY)
  window(b, w - 1.05, w + 1.05, 3.05, 4.35, WALL, pick(3) < 0.5 ? 2 : 4, pick(3) < 0.5 ? 2 : 1); window(b, d - 0.48, d + 0.48, 3.15, 4.3, WALL, 1, 2)
  // The end wall can only be seen on the house nearer to the start.
  if (h.side > 0) {
    side(b, WHITE, WALL - 3.4, WALL - 2.4, 3.1, 4.2, h.from, 0.06); side(b, BLACK, WALL - 3.3, WALL - 2.94, 3.2, 4.1, h.from, 0.09); side(b, BLACK, WALL - 2.86, WALL - 2.5, 3.2, 4.1, h.from, 0.09)
    b.tube(BLACK, 0.06, EAVES, { x: WALL - 0.4, z: -h.from + 0.08 }); if (pick(4) < 0.5) b.tube(WHITE, 0.05, 0.02, {}).box(WHITE, 0.5, 0.35, 0.1, { x: WALL - 1.6, y: 2.6, z: -h.from + 0.05 })
    for (const [x, y] of [[-1.3, 1.5], [-4.3, 2.2], [-4.9, 0.8]] as const) side(b, BLACK, WALL + x, WALL + x + 0.34, y, y + 0.03, h.from, 0.02)
  }
  if (pick(5) < 0.4) b.bar(WHITE, 0.03, [WALL - DEEP / 2, EAVES + RIDGE, -(outer + h.side * 1.6)], [WALL - DEEP / 2, EAVES + RIDGE + 1.5, -(outer + h.side * 1.6)]).box(BLACK, 0.9, 0.05, 0.05, { x: WALL - DEEP / 2, y: EAVES + RIDGE + 1.3, z: -(outer + h.side * 1.6) }).box(BLACK, 0.6, 0.05, 0.05, { x: WALL - DEEP / 2, y: EAVES + RIDGE + 1.05, z: -(outer + h.side * 1.6) })
  return b.geometry()
}

const shrub = (b: Batch, x: number, s: number, r: number, squash = 1) => b.ball(BLACK, r, { x, y: r * squash * 0.85, z: -s, sy: squash })
const tree = (b: Batch, x: number, s: number, high: number, r: number, ink: Ink = BLACK) => b.tube(WHITE, 0.14, high, { x, z: -s }, {}, 0.1).ball(ink, r, { x, y: high + r * 0.7, z: -s, sy: 1.12 })
const tuft = (b: Batch, x: number, s: number) => { for (const d of [-0.16, 0, 0.16]) b.bar(BLACK, 0.008, [x + d * 0.4, 0, -s - d * 0.4], [x + d, 0.3 - Math.abs(d) * 0.6, -s - d], { one: 31 }) }
const scuff = (b: Batch, x: number, s: number) => b.line([[x, -s], [x + 0.32, -s - 0.12]]).line([[x + 0.12, -s + 0.16], [x + 0.36, -s + 0.07]])

/** What is between the pavement and a house: a hedge, a wall or a fence, a drive, and whatever they keep in the garden. */
function garden(b: Batch, h: House, i: number) {
  const pick = (n: number) => hash(i, n, 13), at = (m: number) => h.door + h.side * m, gap = [[Math.min(at(-0.7), at(0.7)), Math.max(at(-0.7), at(0.7))]], kind = [0, 1, 2, 0, 2, 1, 0][i % 7]!
  const edge = (s0: number, s1: number) => {
    const l = s1 - s0, z = -(s0 + s1) / 2, x = PAVEMENT - 0.25
    if (l < 0.3) return
    if (kind === 0) b.box(BLACK, 0.5, HEDGE + 0.12, l, { x, z }, { one: true })
    else if (kind === 1) b.box(WHITE, 0.22, HEDGE - 0.06, l, { x, z }).box(BLACK, 0.34, 0.1, l + 0.06, { x, y: HEDGE - 0.06, z })
    else { const n = Math.max(2, Math.round(l / 0.42)); for (let k = 0; k < n; k++) b.box(WHITE, 0.05, HEDGE + 0.14, 0.17, { x, z: -(s0 + (k + 0.5) * l / n) }); b.box(BLACK, 0.04, 0.12, l, { x: x - 0.06, y: 0.36, z }) }
  }
  // Even houses have the drive first, and odd ones have it last.
  const [near, far] = h.side > 0 ? [h.drive + 1.5, h.to] : [h.from, h.drive - 1.5]
  edge(near, gap[0]![0]!); edge(gap[0]![1]!, far); if (h.side > 0) edge(h.drive - 2, h.drive - 1.5)
  for (const o of [-0.78, 0.78]) b.box(WHITE, 0.2, HEDGE + 0.3, 0.2, { x: PAVEMENT - 0.25, z: -(h.door + o) }).ball(BLACK, 0.11, { x: PAVEMENT - 0.25, y: HEDGE + 0.38, z: -(h.door + o) })
  // The path and the drive.
  b.flat(WHITE, STEP.x, PAVEMENT, -(h.door + 0.6), -(h.door - 0.6)); for (let x = STEP.x + 0.7; x < PAVEMENT - 0.2; x += 0.72) b.line([[x, -h.door + 0.6], [x, -h.door - 0.6]])
  b.flat(WHITE, WALL - 3.4, PAVEMENT, -(h.drive + 1.5), -(h.drive - 1.5)); scuff(b, -3.4 - pick(2) * 2, h.drive + 0.5); scuff(b, -7.3, h.drive - 0.6)
  // The garage, with a black door.
  b.box(WHITE, 4, 2.3, 3, { x: WALL - 5.4, z: -h.drive }).box(BLACK, 4.3, 0.16, 3.2, { x: WALL - 5.4, y: 2.3, z: -h.drive })
  for (let n = 0; n < 5; n++) panel(b, BLACK, h.drive - 1.2, h.drive + 1.2, 0.12 + n * 0.39, 0.12 + n * 0.39 + 0.29, WALL - 3.4)

  const w = h.window, end = h.side > 0 ? h.to : h.from
  if (pick(3) < 0.55) { shrub(b, -4.6, w - 0.7, 0.42); shrub(b, -4.75, w + 0.35, 0.34) } else { b.box(WHITE, 0.4, 0.28, 2.2, { x: -4.75, z: -w }); for (let n = 0; n < 4; n++) b.bar(WHITE, 0.02, [-4.75, 0.25, -w + 0.8 - n * 0.53], [-4.75, 0.55, -w + 0.8 - n * 0.53]).ball(n % 2 ? BLACK : WHITE, 0.11, { x: -4.75, y: 0.62, z: -w + 0.8 - n * 0.53 }, {}, 1) }
  const what = Math.floor(pick(4) * 5), gs = end - h.side * 0.75
  if (what === 0) { b.cone(BLACK, 0.42, 1.5, { x: -4.7, y: 0.22, z: -gs }).tube(WHITE, 0.24, 0.24, { x: -4.7, z: -gs }, {}, 0.3) }
  else if (what === 1) b.tube(WHITE, 0.16, 0.75, { x: -4.7, z: -gs }, {}, 0.1).tube(WHITE, 0.2, 0.14, { x: -4.7, y: 0.75, z: -gs }, {}, 0.42) // a bird bath
  else if (what === 2) { b.taper(WHITE, 0.26, 0.36, 0.2, 0.18, 0.16, { x: -4.7, z: -gs }).ball(WHITE, 0.12, { x: -4.7, y: 0.45, z: -gs }).cone(BLACK, 0.13, 0.32, { x: -4.7, y: 0.52, z: -gs }) } // a gnome
  else if (what === 3) tree(b, -4.7, gs, 1.1, 0.75)
  else { shrub(b, -5, gs, 0.5, 0.8); shrub(b, -4.3, gs - h.side * 0.2, 0.32) }
  for (let n = 0; n < 4; n++) tuft(b, -2.9 - pick(10 + n) * 1.4, h.door + h.side * (1.9 + pick(20 + n) * 3.6))
}

const letters: Record<string, [number, number, number, number][]> = { // strokes on a grid 2 wide and 4 high
  N: [[0, 0, 0, 4], [0, 4, 2, 0], [2, 0, 2, 4]], E: [[0, 0, 0, 4], [0, 0, 2, 0], [0, 2, 1.7, 2], [0, 4, 2, 4]], W: [[0, 4, 0.5, 0], [0.5, 0, 1, 3], [1, 3, 1.5, 0], [1.5, 0, 2, 4]], S: [[2, 4, 0, 4], [0, 4, 0, 2], [0, 2, 2, 2], [2, 2, 2, 0], [2, 0, 0, 0]],
}
/** Where he starts: the paper shop. Its door is at `s`. */
export const SHOP = -17
function shop(b: Batch) {
  const from = SHOP - 4, to = SHOP + 4, z = -SHOP, x = WALL + 1.6
  b.box(WHITE, 8, 4.7, 8, { x: x - 4, z }).box(BLACK, 8.4, 0.24, 8.4, { x: x - 4, y: 4.7, z }).box(WHITE, 1.4, 0.7, 1.4, { x: x - 4, y: 4.94, z: z - 1.6 })
  // The sign and the striped awning.
  panel(b, BLACK, from + 0.3, to - 0.3, 3.05, 4.05, x, 0.12)
  let s = SHOP - 1.95
  for (const letter of 'NEWS') { for (const [x0, y0, x1, y1] of letters[letter]!) b.bar(WHITE, 0.055, [x + 0.16, 3.27 + y0 * 0.14, -(s + x0 * 0.33)], [x + 0.16, 3.27 + y1 * 0.14, -(s + x1 * 0.33)], { one: 30 }); s += 1.08 }
  for (let n = 0; n < 12; n++) { const at = from + 0.4 + n * 0.6; b.poly(n % 2 ? BLACK : WHITE, [[0, 0.3], [1.25, 0.3], [1.25, -0.3], [0, -0.3]], 0, { x: x + 0.1, y: 2.95, z: -(at + 0.3), rz: -0.5 }).box(n % 2 ? BLACK : WHITE, 0.03, 0.2, 0.6, { x: x + 1.19, y: 2.17, z: -(at + 0.3) }) }
  window(b, from + 0.5, SHOP - 0.9, 0.7, 2.7, x, 3, 1); window(b, SHOP + 0.9, to - 0.5, 0.7, 2.7, x, 3, 1); panel(b, BLACK, SHOP - 0.5, SHOP + 0.5, 0.05, 2.4, x, 0.06); panel(b, WHITE, SHOP - 0.32, SHOP + 0.32, 1.1, 2.2, x + 0.06, 0.03)
  side(b, WHITE, x - 5, x - 3.6, 1.4, 2.8, from, 0.06); side(b, BLACK, x - 4.9, x - 3.7, 1.5, 2.7, from, 0.09)
  // An A-board and a rack of papers outside.
  b.add(new Batch().gable(WHITE, 0.7, 1, 0.8).geometry(), WHITE, { x: -2.9, z: -(SHOP + 2.4) }); for (let n = 0; n < 3; n++) b.box(BLACK, 0.02, 0.05, 0.5 - n * 0.1, { x: -2.69 + 0.07 * (1 - n), y: 0.4 + n * 0.16, z: -(SHOP + 2.4), rz: 0.35 })
  b.box(WHITE, 0.6, 0.55, 1.5, { x: -3.4, z: -(SHOP - 2.4) }); for (let n = 0; n < 3; n++) b.box(WHITE, 0.44, 0.16, 0.38, { x: -3.4, y: 0.55, z: -(SHOP - 2.9 + n * 0.5) }).box(BLACK, 0.46, 0.03, 0.08, { x: -3.4, y: 0.7, z: -(SHOP - 2.9 + n * 0.5) })
}

const FAR = 8, PARK = 15.5
/** The ground, and everything on it that doesn't matter to the game: 24 metres at a time. */
function ground(p: number) {
  const b = new Batch(), a = p * PAIR, z0 = -(a + PAIR), z1 = -a, pick = mulberry32(p * 97 + 1000), built = p >= 0 && p < 10
  b.flat(WHITE, PAVEMENT, 0, z0, z1).flat(WHITE, 0, 0.16, z0, z1).flat(WHITE, 5.84, 6, z0, z1).flat(WHITE, 6, FAR, z0, z1)
  for (let s = a + 1; s < a + PAIR; s += 2) { b.line([[PAVEMENT, -s], [0, -s]]); if ((s - a) % 4 === 1) b.line([[6, -s], [FAR, -s]]) }
  for (let s = a + 1; s < a + PAIR; s += 6) b.box(BLACK, 0.13, 0.012, 2.4, { x: 3, z: -(s + 1.2) })
  for (let n = 0; n < 5; n++) scuff(b, 0.6 + pick() * 4.6, a + pick() * PAIR)
  const drain = a + 6 + pick() * 10; b.box(WHITE, 0.5, 0.012, 0.8, { x: 0.45, z: -drain }); for (let n = 0; n < 4; n++) b.box(BLACK, 0.4, 0.014, 0.08, { x: 0.45, z: -(drain - 0.27 + n * 0.18) })
  if (p % 3 === 1) { b.tube(WHITE, 0.42, 0.014, { x: 4.3, z: -(a + 15) }, {}, 0.42, 20); b.tube(WHITE, 0.3, 0.018, { x: 4.3, z: -(a + 15) }, {}, 0.3, 20) }

  // The far side stays low, so it never hides him: railings, then a bit of park.
  for (let s = a + 0.5; s < a + PAIR; s += 1) b.box(BLACK, 0.05, 0.62, 0.05, { x: FAR + 0.25, z: -s })
  b.box(BLACK, 0.07, 0.07, PAIR, { x: FAR + 0.25, y: 0.55, z: -(a + PAIR / 2) })
  for (let n = 0; n < 9; n++) tuft(b, FAR + 1 + pick() * 6.4, a + pick() * PAIR)
  for (let n = 0; n < 2; n++) { const s = a + 3 + pick() * 18, x = FAR + 2.2 + pick() * 4.4; if (pick() < 0.6) { shrub(b, x, s, 0.7, 0.75); shrub(b, x + 0.8, s + 0.4, 0.5, 0.75) } else tree(b, x + 1.5, s, 0.7, 0.95) }
  if (p % 2 === 0) { const s = a + 7; b.box(WHITE, 0.5, 0.08, 1.9, { x: FAR + 1.2, y: 0.42, z: -s }).box(WHITE, 0.07, 0.42, 1.9, { x: FAR + 1.5, y: 0.56, z: -s }); for (const o of [-0.7, 0.7]) b.box(BLACK, 0.45, 0.42, 0.09, { x: FAR + 1.2, z: -(s + o) }) }
  else { const s = a + 16; b.add(new Batch().tube(BLACK, 1, 0.01, {}, {}, 1, 22).geometry(), BLACK, { x: FAR + 3.4, z: -s, sx: 1.5, sz: 2.6 }, { one: true }); for (const o of [-0.8, 0.5]) b.ball(WHITE, 0.17, { x: FAR + 3.2 + o * 0.4, y: 0.12, z: -(s + o), sz: 1.6 }).ball(WHITE, 0.09, { x: FAR + 3.2 + o * 0.4, y: 0.36, z: -(s + o + 0.24) }) } // a duck pond
  if (p % 3 === 0) { const s = a + 20, x = 7.2; b.tube(BLACK, 0.24, 1.15, { x, z: -s }).tube(BLACK, 0.29, 0.1, { x, y: 1.15, z: -s }, {}, 0.2); b.box(WHITE, 0.03, 0.05, 0.24, { x: x + 0.24, y: 0.9, z: -s }) } // a postbox
  b.line([[PARK, z1], [PARK, z0]])

  if (built) {
    for (const i of [p * 2, p * 2 + 1]) garden(b, HOUSES[i]!, i)
    b.box(BLACK, 4, 0.66, 0.3, { x: -4.55, z: -(a + 0.15) }, { one: true }) // the hedge between next door and them
  } else for (let n = 0; n < 5; n++) { const s = a + pick() * PAIR, x = PAVEMENT - 1 - pick() * 2; if (p !== -1 || s > SHOP + 6) shrub(b, x, s, 0.4 + pick() * 0.3) }
  if (p === -1) shop(b)
  // Over the roofs: the trees in the back gardens, and a fence.
  for (let n = 0; n < 5; n++) { const s = a + (n + 0.2 + pick() * 0.6) * PAIR / 5; tree(b, WALL - DEEP - 3 - pick() * 4, s, 1.8 + pick() * 1.8, 1.2 + pick() * 0.9, pick() < 0.75 ? BLACK : WHITE) }
  if (built || p === -1) b.box(WHITE, 0.1, 1.5, PAIR, { x: WALL - DEEP - 8.4, z: -(a + PAIR / 2) })
  if (p === 10) for (let n = 0; n < 6; n++) b.flat(BLACK, 0.4 + n * 0.94, 0.4 + n * 0.94 + 0.5, -(a + 12.5), -(a + 9.5)) // a zebra crossing
  return b.geometry()
}

/** A hole in the glass. */
function hole(h: House, black: boolean) {
  const b = new Batch(), points = Array.from({ length: 16 }, (_, i) => { const r = i % 2 ? 0.2 : 0.46 + hash(i, 1, 4) * 0.34, t = i / 16 * Math.PI * 2; return [Math.cos(t) * r * 1.05, Math.sin(t) * r * 1.15] as const })
  b.negative = black
  return b.poly(WHITE, points, 0, { x: WALL + 0.74, y: 1.55, z: -h.window, rz: -Math.PI / 2 }).geometry()
}

/** The street, and who lives in it. */
export class Houses {
  readonly root = new Group()
  private homes: { mesh: Mesh; white: ReturnType<typeof still>; black: ReturnType<typeof still>; hole: Mesh }[]
  constructor() {
    for (let p = -2; p < 13; p++) { const g = still(ground(p)); this.root.add(print(g.seen, true, g.cast)) }
    this.homes = HOUSES.map((h, i) => {
      const white = still(house(h, i, false)), black = still(house(h, i, true)), mesh = print(white.seen, true, white.cast), broken = print(hole(h, false), false)
      broken.visible = false; this.root.add(mesh, broken)
      return { mesh, white, black, hole: broken }
    })
  }
  /** Opens the curtains on a new day. */
  set(customers: readonly number[]) {
    this.homes.forEach((home, i) => {
      const g = customers.includes(i) ? home.white : home.black
      home.mesh.geometry = g.seen; (home.mesh.children[0] as Mesh).geometry = g.cast; home.hole.visible = false
      home.hole.geometry.dispose(); home.hole.geometry = hole(HOUSES[i]!, !customers.includes(i))
    })
  }
  smash(i: number) { this.homes[i]!.hole.visible = true }
}
