// Two bots. One plays perfectly, to prove that every day can be ridden. The other plays like a person.
import { across } from '../src/sim/Round.ts'
import { MOVES } from '../src/sim/Street.ts'

/** How far up the street a door is. */
const door = h => Math.floor(h / 2) * 24 + (h % 2 ? 18.5 : 5.5)
const LANES = [-1.6, -1, -0.5, 0.4, 1.5, 2.2, 3, 3.9, 4.6, 5.4]

/** Looks for a way to ride a day without a crash, delivering all it can. Tries `lanes` of ways at once and keeps the best for each part of the road. */
export function solve(Round, job, sorts = [[0, 0], [-1, 0], [1, 0], [0, 1], [0, -1]]) {
  let beam = [new Round(job)]
  const doors = job.customers.map(door)
  const good = r => r.served.filter(Boolean).length * 100 + r.papers * 3 - r.windows * 200
  for (let t = 0; t < 1200; t++) { // each remembers how it got there: see ride()
    const best = new Map()
    for (const from of beam) for (const [steer, push] of sorts) {
      const r = from.copy(); r.windows ??= 0
      let bad = false
      r.way = { from: from.way, ticks: [] }
      for (let i = 0; i < 12 && !r.over && !bad; i++) {
        let toss = false
        if (r.papers && !r.flying.length && doors.some(d => d > r.s && d < r.s + 8)) { const a = r.aim(); toss = (a.fate === 'step' || a.fate === 'letterbox') && r.takes(a.house) && !r.served[a.house] }
        r.way.ticks.push([steer, push, toss])
        for (const e of r.step(steer, push, toss)) if (e.type === 'crash') bad = true; else if (e.type === 'missed') r.lost = (r.lost ?? 0) + 1
      }
      if (bad) continue
      if (r.over) return r
      const key = `${LANES.findLastIndex(l => r.x >= l)},${Math.round(r.v / 3)}`, score = good(r) - (r.lost ?? 0) * 150 + r.s, old = best.get(key)
      if (!old || score > old.score) best.set(key, { r, score })
    }
    beam = [...best.values()].map(b => b.r)
    if (!beam.length) return
  }
}

/** What to press in each tick to ride a day the way it was solved: [steer, push, throw]. */
export function ride(solved) { const all = []; for (let w = solved.way; w; w = w.from) all.unshift(w.ticks); return all.flat() }

const gauss = random => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(Math.PI * 2 * random())
/** Sees what is coming 0.25 seconds late, steers for a gap, and throws with a person's timing. `lane` is where it likes to be. */
export function play(Round, job, random, { lane = -0.9, delay = 15, slip = 0.09 } = {}) {
  const r = new Round(job), seen = [], events = []
  let hold = 0, plan = lane
  while (!r.over) {
    seen.push({ s: r.s, x: r.x, v: r.v, things: r.things.filter(t => !t.hit && t.kind !== 'bundle' && t.s > r.s - 2 && t.s < r.s + 14).map(t => ({ ...t })) })
    const now = seen.length > delay ? seen.shift() : seen[0]
    // Lights flash on a drive: get past before the car is out, if there's time.
    const beats = t => t.kind === 'car' && t.t >= 0 && t.s > r.s - 3 && (t.s + 1.5 - r.s) / Math.max(r.v, 8) + t.t < 2.1, rush = now.things.some(beats)
    // The lane with the fewest things in it for as far as it can see, and the shortest way over.
    const cost = l => Math.abs(l - r.x) * 0.5 + Math.abs(l - lane) * 0.8 + now.things.reduce((sum, t) => {
      const ahead = t.s - r.s
      if (t.kind === 'dog' || ahead < -t.hs - 0.6 || beats(t)) return sum
      const then = t.t + delay / 60 + Math.max(0, ahead) / Math.max(3, r.v) // when he gets there, allowing for how late he saw it
      const x = MOVES.has(t.kind) && t.t >= 0 ? across(t.kind, then) : t.x
      const wide = (t.kind === 'hole' && Math.abs(l - 2.2) < 0.3 ? -1 : t.hx) + 0.42
      const between = ahead - t.hs < 3.5 && x > Math.min(l, r.x) - wide && x < Math.max(l, r.x) + wide // in the way of getting there
      return sum + (Math.abs(l - x) < wide || between ? 60 / (3 + Math.max(0, ahead)) : 0)
    }, 0)
    if (r.time * 60 % 6 < 1) plan = LANES.reduce((a, b) => cost(b) < cost(a) - 0.8 ? b : a, plan)
    const off = plan - r.x, chased = r.things.some(t => t.kind === 'dog' && t.t >= 0 && !t.hit && t.mood !== 'fed' && t.mood !== 'bored' && t.s < r.s + 3)
    if (hold > 0) hold--
    let toss = false
    if (hold === 1) { toss = true; hold = 0 } else if (!hold && r.papers && !r.flying.length && !r.down) {
      const a = r.aim(), late = r.job.customers.find(h => !r.served[h] && Math.abs(a.paper.s - door(h)) < 0.12)
      if (late !== undefined) hold = Math.max(1, Math.round(2 + gauss(random) * slip * 60))
    }
    events.push(...r.step(Math.abs(off) < 0.12 ? 0 : Math.max(-1, Math.min(1, off * 2)), chased || rush ? 1 : cost(plan) > 5 ? -1 : 0, toss))
  }
  return { round: r, events }
}
