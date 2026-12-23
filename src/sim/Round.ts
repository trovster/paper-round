import { clamp } from './Noise.ts'
import { BAY, DAYS, DOOR, END, FIRST_CUSTOMERS, HEDGE, HOUSES, LEFT, MONDAY, MOVES, PAVEMENT, PLANK, RIGHT, START, STEP, SUNDAY, WALL, gust, heavy, things } from './Street.ts'
import type { Kind, Thing } from './Street.ts'

export const TICK = 1 / 60
export const TUNE = {
  slow: 3.5, cruise: 6, fast: 9,
  /** How quickly he speeds up and slows down, and steers. */
  push: 7, brake: 9, steer: 5, turn: 32,
  /** A throw: sideways, up, and the height of his hand. */
  throw: 11, lift: 2.5, hand: 1.14, gravity: 9.81, again: 0.22,
  /** Sunday's paper. It falls 1.5 m short. */
  heavy: 9.1,
  /** How far the strongest wind carries a paper by the time it lands, and how long that takes. */
  wind: 1.5, air: 0.8,
  bag: 10, sunday: 6, bundle: 5,
  /** Seconds on the ground, and seconds afterwards when nothing can hit him. */
  down: 1, grace: 1.2,
  /** How far away anything that moves notices him. At full speed that is 1.6 seconds. */
  notice: 15, warning: 1.5,
  dog: 7.6, dogSide: 3.2, chase: 3.2, bite: 1.3,
} as const
export const PAY = { step: 10, letterbox: 25, window: -50 } as const
/** How many he starts with. A crash costs one, and he gets another each morning. */
export const LIVES = 3

/** How the week is going. */
export interface Job { week: number; day: number; customers: readonly number[]; pay: number; lives: number }
export const hired = (): Job => ({ week: 1, day: MONDAY, customers: FIRST_CUSTOMERS, pay: 0, lives: LIVES })

export interface Paper { s: number; x: number; h: number; vs: number; vx: number; vh: number; /** The push of the wind. */ blow: number; t: number }
/** Where a paper ended up. */
export type Fate = 'letterbox' | 'step' | 'window' | 'garden' | 'hedge' | 'drive' | 'road' | 'dog'
export type Event =
  | { type: 'throw'; paper: Paper } | { type: 'empty' } | { type: 'bundle'; thing: Thing }
  | { type: 'paper'; paper: Paper; fate: Fate; house: number; /** Whether they take the paper. */ customer: boolean; pay: number }
  | { type: 'notice'; thing: Thing } | { type: 'chase'; thing: Thing }
  | { type: 'crash'; thing: Thing; last: boolean }
  | { type: 'missed'; house: number }
  | { type: 'over' }

/** The house whose land this is. */
export const houseAt = (s: number) => { const p = clamp(Math.floor(s / 24), 0, 9); return p * 2 + (s - p * 24 < 12 ? 0 : 1) }
const gate = (s: number) => { const h = HOUSES[houseAt(s)]!; return Math.abs(s - h.door) < 0.7 || Math.abs(s - h.drive) < 1.5 }

/** Moves a paper on. Says where it ended up, if it has. */
export function fly(p: Paper, dt = TICK): Fate | undefined {
  const was = p.x
  p.t += dt; p.vs += p.blow * dt; p.s += p.vs * dt; p.x += p.vx * dt; p.h += (p.vh - TUNE.gravity * dt / 2) * dt; p.vh -= TUNE.gravity * dt
  const h = HOUSES[houseAt(p.s)]!, off = Math.abs(p.s - h.door)
  if (was > PAVEMENT && p.x <= PAVEMENT && p.h < HEDGE && !gate(p.s)) return 'hedge'
  if (p.x <= WALL) {
    p.x = WALL
    if (off <= DOOR.half && p.h >= DOOR.low) return 'letterbox'
    if (off <= STEP.half) return 'step'
    if (Math.abs(p.s - h.window) <= BAY && p.h > 0.6 && p.h < 2.4) return 'window'
    return p.s > h.from && p.s < h.to ? 'garden' : 'drive'
  }
  if (p.h > 0) return
  p.h = 0
  if (p.x > PAVEMENT) return 'road'
  if (p.x <= STEP.x && off <= STEP.half) return 'step'
  return Math.abs(p.s - h.drive) < 1.5 ? 'drive' : 'garden'
}

/** Where something that crosses the road has got to, `t` seconds after it noticed him. */
export function across(kind: Kind, t: number) {
  if (kind === 'car') { const u = Math.max(0, t - 1.6); return -4.6 + Math.min(6.2, 2.6 * (u < 0.7 ? u * u / 1.4 : u - 0.35)) } // it pulls away gently
  const back = (from: number) => Math.min(14, from + 3.6 * Math.max(0, t - 5.4)) // the child fetches the ball
  return kind === 'ball' ? Math.max(12 - 4 * t, back(-1.6)) : Math.max(14.5 - 3.6 * t, back(-1.34))
}

/** What happened in a day: enough to write a newspaper. */
export interface Report {
  week: number; day: number; customers: number
  delivered: number; letterboxes: number; missed: number; windows: number; /** Windows of people who don't take the paper. */ others: number
  crashes: Kind[]; /** How many are left. */ lives: number; fed: number; thrown: number; earned: number; pay: number
  lost: number; gained: number; perfect: boolean; sacked?: 'crashes' | 'customers'
}

/** One day's round. It is all plain data, so that a test can copy one and try things. */
export class Round {
  readonly job: Job
  s = START; x = -0.9; v: number = TUNE.cruise; vx = 0; time = 0
  papers: number
  /** Seconds left on the ground, and of not being hit. */
  down = 0; grace = 0
  /** Where a crash is pushing him, to get him past what he hit. */
  private aside = 0
  private wait = 0
  flying: Paper[] = []
  things: Thing[]
  /** For each house. */
  served: ('' | 'step' | 'letterbox')[] = HOUSES.map(() => '')
  smashed: boolean[] = HOUSES.map(() => false)
  passed = 0
  thrown = 0; fed = 0; earned = 0
  crashes: Kind[] = []
  over = false

  constructor(job: Job) { this.job = job; this.things = things(job.week, job.day); this.papers = this.bag }
  get bag() { return heavy(this.job.day) ? TUNE.sunday : TUNE.bag }
  get lives() { return this.job.lives - this.crashes.length }
  get wind() { return gust(this.s, this.job.week, this.job.day) }
  takes(house: number) { return this.job.customers.includes(house) }
  copy(): Round {
    const r: Round = Object.assign(Object.create(Round.prototype), this)
    r.flying = this.flying.map(p => ({ ...p })); r.things = this.things.map(t => t.hit || t.s < this.s - 30 || t.s > this.s + 30 ? t : { ...t })
    r.served = [...this.served]; r.smashed = [...this.smashed]; r.crashes = [...this.crashes]
    return r
  }

  private paper(): Paper {
    return { s: this.s, x: this.x, h: TUNE.hand, vs: this.v, vx: -(heavy(this.job.day) ? TUNE.heavy : TUNE.throw), vh: TUNE.lift, blow: this.wind * 2 * TUNE.wind / TUNE.air ** 2, t: 0 }
  }
  /** Where a paper would end up if he threw it now. */
  aim() { const paper = this.paper(); let fate: Fate | undefined; while (!fate) fate = fly(paper); return { paper, fate, house: houseAt(paper.s) } }

  /** One tick. `steer` is -1 for left to 1 for right, and `push` is -1 for slower to 1 for faster. */
  step(steer: number, push: number, toss = false): Event[] {
    const events: Event[] = [], dt = TICK
    if (this.over) return events
    this.time += dt; this.wait = Math.max(0, this.wait - dt)
    const home = this.s >= END

    if (this.down > 0) {
      this.down -= dt; this.v = Math.max(0, this.v - 14 * dt); this.x += (this.aside - this.x) * Math.min(1, dt * 5); this.vx = 0
      if (this.down <= 0) {
        this.down = 0; this.grace = TUNE.grace; this.v = TUNE.slow
        if (!this.lives) { this.over = true; events.push({ type: 'over' }); return events }
      }
    } else {
      this.grace = Math.max(0, this.grace - dt)
      const want = push > 0 ? TUNE.cruise + (TUNE.fast - TUNE.cruise) * Math.min(1, push) : TUNE.cruise + (TUNE.cruise - TUNE.slow) * Math.max(-1, push)
      this.v += clamp(want - this.v, -TUNE.brake * dt, TUNE.push * dt)
      this.vx += clamp((home ? 0 : clamp(steer, -1, 1)) * TUNE.steer - this.vx, -TUNE.turn * dt, TUNE.turn * dt)
      this.x += this.vx * dt
      if (this.x < LEFT || this.x > RIGHT) { this.x = clamp(this.x, LEFT, RIGHT); this.vx = 0 }
      if (toss && !home) this.toss(events)
    }
    this.s += this.v * dt

    for (const t of this.things) {
      if (t.s > this.s + 30) break // they are in order, and only move once he is near
      if (t.hit || t.s < this.s - 30) continue
      if (MOVES.has(t.kind)) { if (t.t >= 0) { t.t += dt; this.move(t, dt, events) } else if (t.s - this.s < TUNE.notice) { t.t = 0; events.push({ type: 'notice', thing: t }) } }
      if (!home && !this.down && this.touches(t)) this.meet(t, events)
    }
    for (const p of [...this.flying]) this.follow(p, events)
    while (this.passed < HOUSES.length && this.s > HOUSES[this.passed]!.door + 1.5 && !this.flying.length) {
      const i = this.passed++
      if (this.takes(i) && !this.served[i]) events.push({ type: 'missed', house: i })
    }
    if (home && this.s > END + 6 && !this.flying.length) { this.over = true; events.push({ type: 'over' }) }
    return events
  }

  private toss(events: Event[]) {
    if (this.wait) return
    this.wait = TUNE.again
    if (!this.papers) { events.push({ type: 'empty' }); return }
    const paper = this.paper()
    this.papers--; this.thrown++; this.flying.push(paper); events.push({ type: 'throw', paper })
  }

  private follow(p: Paper, events: Event[]) {
    let fate = fly(p)
    const dog = this.things.find(t => t.kind === 'dog' && !t.hit && t.t >= 0 && (t.mood === 'waiting' || t.mood === 'chasing') && Math.hypot(t.s - p.s, t.x - p.x) < TUNE.bite)
    if (dog && fate !== 'window' && fate !== 'letterbox') { fate = 'dog'; dog.mood = 'fed'; this.fed++; p.s = dog.s; p.x = dog.x }
    if (!fate) return
    this.flying.splice(this.flying.indexOf(p), 1)
    const house = houseAt(p.s), customer = this.takes(house)
    let pay = 0
    if (fate === 'window') { if (this.smashed[house]) fate = 'garden'; else { this.smashed[house] = true; if (customer) pay = PAY.window } }
    else if ((fate === 'step' || fate === 'letterbox') && customer && !this.served[house]) { this.served[house] = fate; pay = PAY[fate] }
    this.earned += pay
    events.push({ type: 'paper', paper: p, fate, house, customer, pay })
  }

  private move(t: Thing, dt: number, events: Event[]) {
    const { t: at } = t
    if (t.kind !== 'dog') t.x = across(t.kind, at)
    else if (t.mood === 'waiting') { if (at > TUNE.warning && this.s > t.s + 1) { t.mood = 'chasing'; t.t = TUNE.warning; events.push({ type: 'chase', thing: t }) } }
    else if (t.mood === 'chasing') {
      if (at > TUNE.warning + TUNE.chase || this.down) { t.mood = 'bored'; return }
      t.s += clamp(this.s - t.s, -TUNE.dog * dt, TUNE.dog * dt); t.x += clamp(this.x - t.x, -TUNE.dogSide * dt, TUNE.dogSide * dt)
    }
  }
  private touches(t: Thing) {
    if (t.kind === 'dog' && t.mood !== 'chasing') return false
    if (t.kind === 'hole') return Math.abs(this.s - t.s) < t.hs && Math.abs(this.x - t.x) < t.hx && Math.abs(this.x - PLANK.x) > PLANK.half
    return Math.abs(this.s - t.s) < t.hs + 0.5 && Math.abs(this.x - t.x) < t.hx + 0.22
  }
  private meet(t: Thing, events: Event[]) {
    if (t.kind === 'bundle') {
      if (this.papers >= this.bag) return
      t.hit = true; this.papers = Math.min(this.bag, this.papers + TUNE.bundle); events.push({ type: 'bundle', thing: t }); return
    }
    if (this.grace) return
    t.hit = true; this.crashes.push(t.kind); this.down = TUNE.down; this.v = Math.min(this.v, 4)
    // To the nearer side of whatever it was, if there's room.
    const left = t.x - t.hx - 0.4, right = t.x + t.hx + 0.4
    this.aside = t.kind === 'hole' ? PLANK.x : left < LEFT ? right : right > RIGHT ? left : this.x < t.x ? left : right
    events.push({ type: 'crash', thing: t, last: !this.lives })
  }

  /** The end of the day: what happened, and tomorrow's job if there is one. */
  finish(): { report: Report; next?: Job } {
    const { job } = this, all = job.customers, kept = all.filter(h => this.served[h] && !this.smashed[h])
    const perfect = kept.length === all.length, fresh = perfect ? HOUSES.findIndex((_, i) => !all.includes(i)) : -1
    const customers = fresh < 0 ? kept : [...kept, fresh].sort((a, b) => a - b), pay = Math.max(0, job.pay + this.earned)
    const sacked = !this.lives ? 'crashes' : customers.length ? undefined : 'customers'
    const report: Report = {
      week: job.week, day: job.day, customers: all.length, delivered: all.filter(h => this.served[h]).length, letterboxes: all.filter(h => this.served[h] === 'letterbox').length,
      missed: all.filter(h => !this.served[h]).length, windows: all.filter(h => this.smashed[h]).length, others: this.smashed.filter((s, i) => s && !this.takes(i)).length,
      crashes: this.crashes, lives: this.lives, fed: this.fed, thrown: this.thrown, earned: this.earned, pay, lost: all.length - kept.length, gained: fresh < 0 ? 0 : 1, perfect, sacked,
    }
    if (sacked) return { report }
    const last = job.day === SUNDAY
    return { report, next: { week: job.week + (last ? 1 : 0), day: last ? MONDAY : job.day + 1, customers, pay, lives: Math.max(last ? LIVES : 0, this.lives + 1) } } // a new week never starts with fewer than the first
  }
}
export const dayName = (day: number) => DAYS[day]!
