import { mulberry32 } from './Noise.ts'

// Metres. `s` is how far up the street, and `x` is across it: 0 is the kerb, and minus is towards the houses, which are on the left.
export const ROAD = 6
export const PAVEMENT = -2
export const WALL = -6
/** The doorstep: its front edge, and half its width. */
export const STEP = { x: -4.87, half: 1.3 }
/** Half the width of a door, and how high a paper has to be to go through the letterbox. */
export const DOOR = { half: 0.54, low: 0.85 }
export const HEDGE = 0.6
/** Where he can ride. */
export const LEFT = -1.75
export const RIGHT = 5.7
export const START = -20
export const END = 250
export const PAIR = 24
export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const
export const [MONDAY, TUESDAY, WEDNESDAY, THURSDAY, FRIDAY, SATURDAY, SUNDAY] = [0, 1, 2, 3, 4, 5, 6] as const

export interface House { door: number; /** Where the walls, the bay window and the drive are along the street. */ from: number; to: number; window: number; drive: number; /** Which way the window is from the door. */ side: 1 | -1 }
/** Semi-detached: each pair shares a wall, with a door and a drive at either end. */
export const HOUSES: readonly House[] = Array.from({ length: 20 }, (_, i) => {
  const a = Math.floor(i / 2) * PAIR, side = i % 2 ? -1 : 1, at = (m: number) => side > 0 ? a + m : a + PAIR - m
  return { door: at(5.5), from: Math.min(at(4), at(12)), to: Math.max(at(4), at(12)), window: at(8.3), drive: at(2), side }
})
/** Half the width of a bay window. */
export const BAY = 1.3
export const FIRST_CUSTOMERS: readonly number[] = [0, 2, 3, 6, 8, 9, 12, 14, 17, 18]

export type Kind = 'lamp' | 'bin' | 'parked' | 'bundle' | 'dog' | 'car' | 'hole' | 'cone' | 'ball' | 'child'
export interface Thing {
  kind: Kind; s: number; x: number
  /** Half its size along the street and across it. */
  hs: number; hx: number
  /** The first day it is there. */
  day: number
  /** Which way round it is, for variety. */
  turn: number
  /** For anything that moves: seconds since it noticed him. Before that, -1. */
  t: number
  mood: 'waiting' | 'chasing' | 'fed' | 'bored'
  /** He has ridden into it, or picked it up. */
  hit: boolean
}
const SIZE: Record<Kind, [hs: number, hx: number]> = { lamp: [0.1, 0.1], bin: [0.3, 0.3], parked: [2.1, 0.85], bundle: [0.5, 0.6], dog: [0.4, 0.2], car: [0.85, 2], hole: [2.5, 1.9], cone: [0.18, 0.18], ball: [0.18, 0.18], child: [0.2, 0.25] }
export const MOVES: ReadonlySet<Kind> = new Set(['dog', 'car', 'ball', 'child'])
/** The way across a hole. */
export const PLANK = { x: 2.2, half: 0.5 }

/** The days that each one of a kind first turns up in week one. Later weeks have more of each from Monday, up to MOST. */
const TURNS_UP = { hole: [THURSDAY, THURSDAY], car: [WEDNESDAY, WEDNESDAY, SATURDAY], dog: [TUESDAY, FRIDAY], ball: [SATURDAY, SATURDAY, SUNDAY] }
const MOST = { hole: 3, car: 4, dog: 3, ball: 4 }
/** Metres between one surprise and the next. */
const GAP = 9

const thing = (kind: Kind, s: number, x: number, day: number, turn = 0): Thing => ({ kind, s, x, hs: SIZE[kind][0], hx: SIZE[kind][1], day, turn, t: -1, mood: 'waiting', hit: false })

/** Everything in the way in a week. It comes from the week and not from chance, so everybody gets the same one. */
export function layout(week: number): Thing[] {
  // Fitting it all in takes a few goes, and always takes the same ones.
  for (let go = 0; ; go++) {
    const random = mulberry32(week * 7919 + go * 104729), out: Thing[] = [], busy: number[] = []
    const order = HOUSES.map((h, i) => ({ h, i, r: random() })).sort((a, b) => a.r - b.r).map(o => o.h)
    let missing = 0
    for (const kind of ['hole', 'car', 'ball', 'dog'] as const) {
      const own = TURNS_UP[kind], days = [...Array<number>(Math.min(week - 1, MOST[kind] - own.length)).fill(MONDAY), ...own]
      for (const [n, day] of days.entries()) {
        const early = n === days.length - own.length // the day's new thing is soon met
        const at = (h: House) => kind === 'car' ? h.drive : kind === 'dog' ? h.door + (h.side > 0 ? 4 : 2.4) : h.window // a dog is always past the door, or it would eat the post
        const h = order.find(o => at(o) > 14 && (!early || at(o) < 110) && busy.every(b => Math.abs(b - at(o)) >= GAP))
        if (!h) { missing++; continue }
        const s = at(h); busy.push(s)
        if (kind === 'hole') {
          out.push(thing('hole', s, PLANK.x, day))
          for (const [ds, x] of [[-3.1, 0.3], [-3.1, 4.1], [3.1, 0.3], [3.1, 4.1]] as const) out.push(thing('cone', s + ds, x, day))
        } else if (kind === 'car') out.push(thing('car', s, -4.6, day))
        else if (kind === 'dog') out.push(thing('dog', s, -3.2, day, h.side))
        else out.push(thing('ball', s, 12, day), thing('child', s, 14.5, day))
      }
    }
    if (missing && go < 500) continue
    const clear = (s: number, gap: number, kinds: Kind[]) => out.every(o => !kinds.includes(o.kind) || Math.abs(o.s - s) > gap)
    for (let p = 0; p < 10; p++) out.push(thing('lamp', p * PAIR + 12, -0.25, MONDAY))
    // Bundles: every third pair of houses, and more on Sunday, when the bag holds fewer.
    for (const p of [2, 5, 8]) out.push(thing('bundle', p * PAIR + 13.5, -1, MONDAY))
    for (const p of [1, 4, 7]) out.push(thing('bundle', p * PAIR + 13.5, -1, SUNDAY))
    const kerb = Array.from({ length: 20 }, (_, i) => Math.floor(i / 2) * PAIR + (i % 2 ? 16 : 8)).map(s => ({ s, r: random() })).sort((a, b) => a.r - b.r)
    let cars = Math.min(11, 6 + week)
    for (const { s, r } of kerb) if (cars && s > 10 && clear(s, 6, ['hole', 'ball', 'parked'])) { out.push(thing('parked', s, 1.05, MONDAY, r)); cars-- }
    let bins = Math.min(14, 6 + week * 2)
    for (const h of order) {
      if (!bins) break
      const inside = random() < 0.55, s = h.door - h.side * 1.9
      if (s > 0 && clear(s, 4, ['car', 'bin'])) { out.push(thing('bin', s, inside ? -1.55 : -0.55, MONDAY, random())); bins-- }
    }
    return out.sort((a, b) => a.s - b.s)
  }
}
export const things = (week: number, day: number) => layout(week).filter(t => t.day <= day)
export const windy = (day: number) => day >= FRIDAY
export const heavy = (day: number) => day === SUNDAY
/** How hard the wind blows up the street: -1 to 1. It changes as he goes along, and not with time. */
export const gust = (s: number, week: number, day: number) => windy(day) ? Math.sin(s / 21 + week * 1.7 + day) * 0.85 + Math.sin(s / 9 + day) * 0.15 : 0
