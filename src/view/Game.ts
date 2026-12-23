import type { WebGLRenderTarget } from 'three'
import { Input } from '../Input.ts'
import { Sound } from '../Sound.ts'
import { readBest, readMuted, saveBest, saveMuted } from '../Storage.ts'
import { clamp, lerp } from '../sim/Noise.ts'
import { Round, TICK, TUNE, hired } from '../sim/Round.ts'
import type { Event, Job, Report } from '../sim/Round.ts'
import { DAYS, END, HOUSES, MONDAY, START } from '../sim/Street.ts'
import { VACANCY, money, story } from '../sim/News.ts'
import type { Shot } from '../sim/News.ts'
import { Boy } from './Boy.ts'
import { Effects } from './Effects.ts'
import { FrontPage } from './FrontPage.ts'
import { Houses } from './Houses.ts'
import { Stage } from './Stage.ts'
import { Things } from './Things.ts'

type State = 'page' | 'riding' | 'paused'
const IDS = ['day', 'pay', 'bag', 'lives', 'round', 'here', 'pops', 'toast', 'hint', 'page', 'photo', 'go', 'mute', 'camera', 'pause', 'resume', 'restart', 'paused'] as const
const icon = (id: string) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', `#i-${id}`); s.append(u); return s }
const show = (s: Element, id: string) => s.firstElementChild!.setAttribute('href', `#i-${id}`)

export class Game {
  static async create(app: HTMLElement, progress: (part: number) => void, ready: () => void) {
    progress(0.3)
    await Promise.all([document.fonts.load('400 40px Gloock'), document.fonts.load('400 16px "Newsreader Variable"')])
    progress(0.7)
    const game = new Game(app)
    await game.stage.renderer.compileAsync(game.stage.scene, game.stage.camera)
    progress(1); game.start(ready)
    return game
  }

  readonly stage: Stage
  readonly input: Input
  round!: Round
  private app: HTMLElement
  private houses = new Houses()
  private things = new Things()
  private effects = new Effects()
  private boy = new Boy()
  private sound?: Sound
  private state: State = 'page'
  /** The next day's job. Without one, he has to apply for it. */
  private job?: Job
  private best = readBest()
  private muted = readMuted()
  private calm = matchMedia('(prefers-reduced-motion: reduce)')
  private options = new URLSearchParams(location.search)

  private was = { s: START, x: 0 }
  private owed = 0
  private toss = false
  private thrown = 9
  private fallen = 9
  private ended = 0
  private time = 0
  private last = 0
  /** How far across the camera has followed him. */
  private across = 0
  /** Today's pictures, one of each kind, and those about to be taken. */
  private shots = new Map<Shot, WebGLRenderTarget>()
  private due: { at: number; shot: Shot; x: number; s: number }[] = []
  private taken = new Set<Shot>()
  private learnt = { steer: false, throw: false }
  private pops: { el: HTMLElement; x: number; y: number; s: number; until: number }[] = []
  private toastEnds = 0
  private controller = new AbortController()
  private watch: ResizeObserver
  private frame = 0
  private stats?: HTMLElement
  private pace = { time: 0, frames: 0 }
  private ui: Record<(typeof IDS)[number], HTMLElement>

  private constructor(app: HTMLElement) {
    this.app = app
    this.ui = Object.fromEntries(IDS.map(id => [id, document.getElementById(id)!])) as typeof this.ui
    const canvas = document.getElementById('scene') as HTMLCanvasElement, { options, ui } = this
    this.stage = new Stage(canvas)
    this.stage.scene.add(this.houses.root, this.things.root, this.effects.root, this.boy.root)
    this.input = new Input(document.getElementById('thumbs')!, {
      throw: () => { this.wake(); if (this.state === 'riding') this.toss = true },
      pause: () => (this.state === 'paused' ? this.resume() : this.pause()), mute: () => this.mute(), screenshot: () => this.screenshot(),
      touched: () => { if (app.classList.contains('touch')) return; app.classList.add('touch'); FrontPage.controls(true); if (this.state === 'page' && ui.page.classList.contains('title')) FrontPage.vacancy(this.best, true) },
    })
    if (matchMedia('(pointer: coarse)').matches || options.has('touch')) app.classList.add('touch')

    const { signal } = this.controller, on = (el: HTMLElement, act: () => void) => el.addEventListener('click', () => { this.wake(); act() }, { signal })
    on(ui.go, () => this.go()); on(ui.resume, () => this.resume()); on(ui.pause, () => this.pause()); on(ui.mute, () => this.mute()); on(ui.camera, () => this.screenshot()); on(ui.restart, () => this.restart())
    addEventListener('blur', () => this.pause(), { signal })
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.pause(); this.sound?.setActive(false) } else this.sound?.setActive(this.state !== 'paused') }, { signal })

    ui.round.append(...HOUSES.map(() => { const li = document.createElement('li'); li.append(icon('yes')); return li }))
    ui.bag.append(...Array.from({ length: TUNE.bag }, () => document.createElement('i')))
    this.watch = new ResizeObserver(() => this.fit()); this.watch.observe(canvas)
    if (options.has('stats')) { this.stats = document.createElement('div'); this.stats.className = 'stats'; app.append(this.stats) }
    ui.mute.setAttribute('aria-pressed', String(this.muted)); FrontPage.controls(this.touch)
    this.fit()

    // Dev options: a day, a week, or a front page from an invented day.
    const day = DAYS.findIndex(d => d.toLowerCase() === options.get('day')?.toLowerCase()), week = Math.max(1, Math.floor(Number(options.get('week'))) || 1)
    if (day >= 0 || options.has('week')) this.begin({ ...hired(), week, day: day < 0 ? MONDAY : day })
    else if (options.has('page')) this.invent(options.get('page')!)
    else this.home()
  }
  private get touch() { return this.app.classList.contains('touch') }
  private start(ready: () => void) {
    this.last = performance.now()
    let first = true
    const loop = (now: number) => {
      this.frame = requestAnimationFrame(loop)
      const ms = now - this.last; this.last = now
      this.tick(clamp(ms / 1000, 0, 0.1))
      if (first) { first = false; ready() } else this.stage.pace(ms)
      if (this.stats) this.count(ms)
    }
    this.frame = requestAnimationFrame(loop)
  }
  private count(ms: number) {
    const p = this.pace, { info } = this.stage.renderer
    p.time += ms; p.frames++
    if (p.time > 500) { this.stats!.textContent = `${Math.round(p.frames / p.time * 1000)} fps  ${info.render.calls} calls  ${Math.round(info.render.triangles / 1000)}k triangles`; p.time = p.frames = 0 }
  }
  private fit() { const c = this.stage.renderer.domElement; if (c.clientWidth && c.clientHeight) this.stage.resize(c.clientWidth, c.clientHeight) }

  // Screens

  private show(state: State) { this.state = state; this.app.dataset.state = state }
  /** Sound can only start inside a press. */
  private wake() {
    try { this.sound ??= new Sound(this.muted) } catch { return }
    if (this.state !== 'paused') this.sound.setActive(true)
  }
  private mute() { this.muted = !this.muted; saveMuted(this.muted); this.wake(); this.sound?.setMuted(this.muted); this.ui.mute.setAttribute('aria-pressed', String(this.muted)) }

  /** Puts everything in its place for a day, before he sets off. */
  private set(job: Job) {
    this.round = new Round(job); this.houses.set(job.customers); this.things.set(this.round.things); this.effects.clear()
    this.was = { s: this.round.s, x: this.round.x }; this.across = this.round.x; this.owed = 0; this.ended = 0; this.thrown = this.fallen = 9; this.toss = false
    this.due = []; this.taken.clear(); this.pops.forEach(p => p.el.remove()); this.pops = []
  }
  private go() { if (this.state !== 'page') return; if (this.job) this.begin(this.job); else this.restart() }
  /** The home screen: the paper with the job in it. */
  private home() { this.show('page'); this.set(hired()); this.job = this.round.job; FrontPage.vacancy(this.best, this.touch); this.develop(VACANCY.shot, true) }
  private restart() { this.home(); this.land(); this.sound?.setActive(true); this.sound?.page() }
  /** A new front page spins in. */
  private land() {
    const sheet = document.querySelector<HTMLElement>('.sheet')!
    sheet.style.animation = 'none'; void sheet.offsetWidth; sheet.style.animation = ''; sheet.scrollTop = 0 // measuring it in between starts the animation again
    this.input.clear(); if (!this.touch) this.ui.go.focus({ preventScroll: true })
  }
  private begin(job: Job) {
    this.set(job); this.job = undefined
    this.ui.day.textContent = DAYS[job.day]!; this.ui.round.querySelectorAll('svg').forEach((s, i) => show(s, job.customers.includes(i) ? 'yes' : 'no')); this.hud()
    this.input.clear(); this.show('riding'); this.sound?.setActive(true); this.sound?.go(); this.toast(job.week > 1 ? `${DAYS[job.day]}, week ${job.week}` : DAYS[job.day]!)
    ;(document.activeElement as HTMLElement | null)?.blur()
  }
  private pause() {
    this.input.clear()
    if (this.state !== 'riding' || this.ended) return
    this.show('paused'); this.sound?.setActive(false); this.ui.resume.focus({ preventScroll: true })
  }
  private resume() { if (this.state !== 'paused') return; this.show('riding'); this.input.clear(); this.sound?.setActive(true); (document.activeElement as HTMLElement | null)?.blur() }

  /** Saves the view. The lettering and buttons aren't on the canvas, so they stay out of the picture. */
  private screenshot() {
    if (this.state === 'page') return
    this.stage.render() // again, because the browser empties the canvas once it has been shown
    this.stage.renderer.domElement.toBlob(blob => { if (blob) void this.save(new File([blob], 'paper-round.png', { type: blob.type })) })
    const flash = document.querySelector('.flash')!
    flash.classList.add('on'); setTimeout(() => flash.classList.remove('on'), 60)
  }
  private async save(file: File) {
    // On an iPhone or iPad only the share sheet can save to Photos. He waits behind it.
    if ('standalone' in navigator && navigator.maxTouchPoints > 1 && navigator.canShare?.({ files: [file] })) {
      this.pause()
      try { return await navigator.share({ files: [file] }) } catch (error) { if ((error as Error).name === 'AbortError') return }
    }
    const url = URL.createObjectURL(file)
    Object.assign(document.createElement('a'), { href: url, download: file.name }).click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }

  /** The day is over: go to press. */
  private publish() {
    const { report, next } = this.round.finish(), record = report.pay > this.best && !this.options.has('day') && !this.options.has('week')
    if (record) { this.best = report.pay; saveBest(this.best) }
    this.print(report, record, next)
    this.sound?.page(); if (report.sacked) this.sound?.sacked(); else if (record && report.day > 0) this.sound?.best()
  }
  private print(report: Report, record: boolean, next?: Job) {
    this.job = next; FrontPage.report(report, Math.max(this.best, report.pay), record && this.best > 0, next); this.develop(story(report).shot)
    this.show('page'); this.land()
  }
  /** A front page from a day that never happened. */
  private invent(what: string) {
    const r: Report = { week: 1, day: 2, customers: 10, delivered: 8, letterboxes: 3, missed: 2, windows: 0, others: 0, crashes: ['hole'], lives: 2, fed: 0, thrown: 12, earned: 125, pay: 395, lost: 2, gained: 0, perfect: false }
    const sacked = what === 'sacked' ? 'crashes' as const : undefined
    this.set(hired()); this.place(0); this.photograph('ride', this.round.x, this.round.s)
    this.print({ ...r, sacked, ...(sacked && { lives: 0 }), ...(what === 'perfect' && { crashes: [], lives: 5, missed: 0, lost: 0, gained: 1, perfect: true }) }, false, sacked ? undefined : { ...hired(), day: 3, pay: r.pay, lives: what === 'perfect' ? 6 : 3 })
  }

  // Pictures

  private photograph(shot: Shot, x: number, s: number) { this.shots.set(shot, this.stage.photograph(x, s, this.shots.get(shot))); this.taken.add(shot) }
  /** Asks for a picture in a moment. The last crash and the last window are the ones that matter, and otherwise the first. */
  private snap(shot: Shot, x: number, s: number, wait = 0) { if (shot === 'crash' || shot === 'window' || !this.taken.has(shot) && !this.due.some(d => d.shot === shot)) this.due.push({ at: this.time + wait, shot, x, s }) }
  private develop(shot: Shot, bike = false) {
    if (bike) { this.boy.gone = true; this.place(0); this.photograph(shot, this.round.x + 0.2, this.round.s + 0.4); this.boy.gone = false }
    const have = this.taken.has(shot) ? shot : this.taken.has('ride') ? 'ride' : [...this.taken][0]
    if (!have) this.photograph('ride', this.round.x, this.round.s)
    this.stage.develop(this.shots.get(have ?? 'ride')!, this.ui.photo as HTMLCanvasElement)
  }

  // Riding

  private toast(text: string) { const { toast } = this.ui; toast.textContent = text; toast.toggleAttribute('data-show', !!text); this.toastEnds = this.time + 1.5 }
  /** A few words over a place in the street. */
  private pop(text: string, x: number, y: number, s: number) { const el = document.createElement('b'); el.textContent = text; this.ui.pops.append(el); this.pops.push({ el, x, y, s, until: this.time + 1.1 }) }
  private hud() {
    const { ui, round } = this, bag = `${round.papers} papers in the bag`, lives = `${round.lives} ${round.lives === 1 ? 'life' : 'lives'}`
    ui.pay.textContent = money(Math.max(0, round.job.pay + round.earned))
    ;[...ui.bag.children].forEach((e, i) => { e.className = i < round.papers ? 'on' : ''; (e as HTMLElement).hidden = i >= round.bag }); ui.bag.setAttribute('aria-label', bag)
    ui.lives.lastElementChild!.textContent = `×${round.lives}`; ui.lives.setAttribute('aria-label', lives)
  }
  private house(i: number, id: string) { show(this.ui.round.children[i]!.firstElementChild!, id) }

  private hear(e: Event) {
    const { round, effects, sound } = this
    if (e.type === 'throw') { sound?.throw(); this.thrown = 0; this.learnt.throw = true }
    else if (e.type === 'empty') { sound?.empty(); this.pop('No papers!', round.x, 2.4, round.s) }
    else if (e.type === 'bundle') { sound?.bundle(); this.pop(`+${TUNE.bundle}`, e.thing.x, 1, e.thing.s) }
    else if (e.type === 'notice') { if (e.thing.kind === 'dog') sound?.bark(); else if (e.thing.kind === 'car') sound?.car(); else if (e.thing.kind === 'ball') sound?.ball() }
    else if (e.type === 'chase') sound?.bark()
    else if (e.type === 'missed') this.house(e.house, 'miss')
    else if (e.type === 'crash') {
      sound?.crash(e.thing.kind); this.fallen = 0; effects.burst(round.x, 0.6, round.s + 0.5, 9, 1.5); navigator.vibrate?.(60)
      this.snap('crash', round.x, round.s + 1, 0.34); this.toast(e.last ? 'Sacked!' : round.lives === 1 ? 'Last chance!' : 'Ouch!')
    } else if (e.type === 'paper') {
      const { paper: p, fate, house } = e, h = HOUSES[house]!
      effects.land(p, fate === 'letterbox' ? 'door' : fate === 'window' || fate === 'dog' ? 'gone' : 'lie')
      if (fate === 'letterbox') { sound?.letterbox(); effects.burst(-5.7, 1, p.s, 7, 0.8) } else if (fate === 'step') { sound?.thud(); effects.burst(Math.max(p.x, -5.5), 0.15, p.s, 8) }
      else if (fate === 'window') { sound?.glass(); effects.glass(h.window); this.houses.smash(house); this.snap('window', -4.4, h.window, 0.14) }
      else if (fate === 'hedge') { sound?.rustle(); effects.rustle(p.x, 0.6, p.s) } else if (fate === 'dog') { sound?.chew(); this.pop('Good boy', p.x, 1.2, p.s); this.snap('dog', p.x, p.s, 0.3) }
      else { sound?.flop(); if (fate === 'garden') effects.rustle(p.x, 0, p.s, 4) }
      if (e.pay) this.pop(e.pay > 0 ? `+${money(e.pay)}` : `−${money(-e.pay)}`, -5.2, fate === 'step' ? 1.2 : 2.6, p.s)
      if (e.pay > 0) { this.house(house, 'done'); this.snap('post', -3.8, h.door, 0.06) }
    } else { this.ended = 0.01; if (round.lives) this.toast('') }
    this.hud()
  }
  private play(dt: number) {
    const { round, input } = this, { steer, push } = input
    if (steer) this.learnt.steer = true
    this.owed += dt
    while (this.owed >= TICK && !round.over) {
      this.owed -= TICK; this.was = { s: round.s, x: round.x }
      for (const e of round.step(steer, push, this.toss)) this.hear(e)
      this.toss = false
    }
    if (round.time > 2 && !this.taken.has('ride')) this.snap('ride', round.x, round.s + 0.6)
    if (this.ended) { this.ended += dt; if (this.ended > 0.7) this.publish() }
  }

  /** Moves everything to where it is now. */
  private place(dt: number) {
    const { round, effects, state, time } = this, t = clamp(this.owed / TICK, 0, 1), s = lerp(this.was.s, round.s, t), x = lerp(this.was.x, round.x, t), riding = state !== 'page', calm = this.calm.matches
    this.boy.update({ s, x, speed: riding && !this.ended ? round.v : 0, side: round.vx, bag: round.papers / round.bag, thrown: this.thrown, fallen: this.fallen, fall: round.lives ? TUNE.down : Infinity, time, dt, calm, waiting: round.s === START && !riding })
    // He flickers while nothing can hit him.
    this.boy.root.visible = !round.grace || calm || Math.floor(round.grace * 12) % 2 === 0
    this.things.update(dt, time, s); effects.papers(round.flying, this.owed)
    const aiming = riding && round.job.week === 1 && round.job.day === MONDAY && !round.down && round.papers && !this.ended && round.s < END ? round.aim() : undefined
    effects.aim(aiming?.paper.x, aiming?.paper.s, aiming && (aiming.fate === 'step' || aiming.fate === 'letterbox') && round.takes(aiming.house) && !round.served[aiming.house])
    if (riding) effects.blow(calm ? round.wind * 0.6 : round.wind, s, dt)
    effects.update(dt)
    return { s, x }
  }
  private tick(dt: number) {
    const { stage, ui, state, round } = this
    if (state === 'paused') dt = 0 // still drawn, because the device might be turned
    this.time += dt; this.thrown += dt; this.fallen += dt
    if (this.toastEnds && this.time > this.toastEnds) { this.toastEnds = 0; ui.toast.removeAttribute('data-show') }
    if (state === 'riding') this.play(dt)
    const { s, x } = this.place(dt)
    this.due = this.due.filter(d => { if (d.at > this.time) return true; this.photograph(d.shot, d.x, d.s); return false })
    // He is low and to the left, looking up the road. A little higher in portrait, above the thumbs.
    this.across += (x - this.across) * (1 - Math.exp(-dt * 3))
    const tall = stage.height > stage.width; stage.look(0.5 + this.across * 0.3, s, tall ? 0.26 : 0.3, tall ? 0.6 : 0.7)
    stage.render()
    const riding = this.state === 'riding'
    this.sound?.ambience(riding && !round.down && !this.ended ? round.v : 0, riding ? round.wind : 0, clamp(1 - round.s / 90, 0, 1))
    if (!riding) return

    this.pops = this.pops.filter(p => { const { x, y } = stage.project(p.x, p.y, p.s); p.el.style.left = `${x}px`; p.el.style.top = `${y}px`; if (this.time < p.until) return true; p.el.remove(); return false })
    ui.here.style.left = `${clamp((s + 6) / 252, 0, 1) * 100}%`
    const first = round.job.week === 1 && round.job.day === MONDAY && round.time > 0.8 && round.time < 30, touch = this.touch
    const hint = !first ? '' : !this.learnt.steer ? (touch ? 'Slide your left thumb to steer' : 'Steer with ← and →') : !this.learnt.throw && round.s > HOUSES[0]!.door - 9 ? (touch ? 'Tap on the right to throw' : 'Press Space to throw') : ''
    ui.hint.toggleAttribute('data-show', !!hint); if (hint && ui.hint.textContent !== hint) ui.hint.textContent = hint
  }

  dispose() { cancelAnimationFrame(this.frame); this.controller.abort(); this.input.dispose(); this.watch.disconnect(); this.stats?.remove(); this.stage.dispose(); this.sound?.setActive(false) }
}
