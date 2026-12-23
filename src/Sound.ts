import { clamp, lerp, mulberry32 } from './sim/Noise.ts'
import type { Kind } from './sim/Street.ts'

const LOUD = 0.9

/** Every sound is synthesised, so there are no recordings to download. */
export class Sound {
  readonly ctx: BaseAudioContext
  private master: GainNode
  private shots: GainNode
  private pink: AudioBuffer
  private air: GainNode
  private airTone: BiquadFilterNode
  private float: GainNode
  /** When the freewheel next ticks, and when a bird next sings. */
  private tickAt = 0
  private birdAt = 0

  /** Create this inside the first press: iOS only lets sound start from a touch. */
  constructor(muted = false, ctx: BaseAudioContext = new AudioContext()) {
    this.ctx = ctx
    this.master = ctx.createGain(); this.master.gain.value = muted ? 0 : LOUD
    const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -14; limit.ratio.value = 12; limit.attack.value = 0.001; limit.release.value = 0.12
    const room = ctx.createGain(); room.gain.value = 0.54 // so that a crash, a window and a dog at once don't distort
    this.master.connect(limit).connect(room).connect(ctx.destination)
    this.shots = ctx.createGain(); this.shots.gain.value = 1.9; this.shots.connect(this.master)
    this.pink = this.noise()
    // The wind.
    const wind = ctx.createBufferSource(); this.airTone = ctx.createBiquadFilter(); this.air = ctx.createGain()
    wind.buffer = this.pink; wind.loop = true; this.airTone.type = 'bandpass'; this.airTone.frequency.value = 500; this.airTone.Q.value = 0.8; this.air.gain.value = 0
    wind.connect(this.airTone).connect(this.air).connect(this.master); wind.start()
    // A milk float, a street or two away: a hum with a wobble.
    this.float = ctx.createGain(); this.float.gain.value = 0; this.float.connect(this.master)
    for (const [f, g] of [[98, 0.5], [147.5, 0.22], [391, 0.05]] as const) { const o = ctx.createOscillator(), level = ctx.createGain(); o.type = 'triangle'; o.frequency.value = f; level.gain.value = g; o.connect(level).connect(this.float); o.start() }
  }
  /** Paul Kellet's pink noise filter, with the end blended into the start so the loop has no click. */
  private noise() {
    const { ctx } = this, buffer = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate), data = buffer.getChannelData(0), random = mulberry32(5)
    let a = 0, b = 0, c = 0
    for (let i = 0; i < data.length; i++) { const w = random() * 2 - 1; a = 0.99765 * a + w * 0.099046; b = 0.963 * b + w * 0.2965164; c = 0.57 * c + w * 1.0526913; data[i] = (a + b + c + w * 0.1848) * 0.16 }
    const fade = Math.floor(ctx.sampleRate / 5)
    for (let i = 0; i < fade; i++) data[data.length - fade + i] = lerp(data[data.length - fade + i]!, data[i]!, i / fade)
    return buffer
  }
  setMuted(muted: boolean) { this.master.gain.setTargetAtTime(muted ? 0 : LOUD, this.ctx.currentTime, 0.04) }
  setActive(active: boolean) { if (this.ctx instanceof AudioContext) void (active ? this.ctx.resume() : this.ctx.suspend()).catch(() => {}) }

  /** One note that slides. */
  private hit(from: number, length: number, loud: number, type: OscillatorType = 'sine', to = from, wait = 0) {
    const { ctx } = this, t = ctx.currentTime + wait, o = ctx.createOscillator(), g = ctx.createGain()
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + length)
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + length)
    o.connect(g).connect(this.shots); o.start(t); o.stop(t + length + 0.02)
  }
  /** A burst of filtered noise that slides. */
  private swish(from: number, to: number, length: number, loud: number, q = 1, wait = 0, type: BiquadFilterType = 'bandpass', rise = Math.min(0.02, length / 4)) {
    const { ctx } = this, t = ctx.currentTime + wait, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain()
    s.buffer = this.pink; f.type = type; f.Q.value = q
    f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + length)
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + rise); g.gain.exponentialRampToValueAtTime(0.0001, t + length)
    s.connect(f).connect(g).connect(this.shots); s.start(t, Math.random() * 3); s.stop(t + length + 0.02)
  }

  /** Call this every frame: the bike, the wind and the morning. `speed` is 0 when he isn't riding. */
  ambience(speed: number, wind: number, early: number) {
    const now = this.ctx.currentTime
    this.air.gain.setTargetAtTime(Math.abs(wind) * 0.42 + clamp((speed - 6) / 3, 0, 1) * 0.07, now, 0.3); this.airTone.frequency.setTargetAtTime(380 + Math.abs(wind) * 480, now, 0.4)
    this.float.gain.setTargetAtTime(speed ? early * 0.03 : 0, now, 0.8)
    if (now > this.birdAt) { if (this.birdAt) this.bird(); this.birdAt = now + 1.4 + Math.random() * (3 + (1 - early) * 6) }
    if (!speed) { this.tickAt = now; return }
    // The freewheel: more ticks the faster he goes. After a pause, don't try to catch up.
    if (this.tickAt < now - 0.2) this.tickAt = now
    while (this.tickAt < now + 0.05) { this.hit(3100 + Math.random() * 300, 0.012, 0.018, 'square', 2300, this.tickAt - now); this.tickAt += 0.42 / speed }
  }
  private bird() {
    const base = 2300 + Math.random() * 1500, notes = 2 + Math.floor(Math.random() * 4), loud = 0.012 + Math.random() * 0.02
    for (let i = 0; i < notes; i++) this.hit(base * (1 + Math.random() * 0.25), 0.07 + Math.random() * 0.06, loud, 'sine', base * (0.85 + Math.random() * 0.5), i * 0.12)
  }

  throw() { this.swish(500, 1700, 0.2, 1.1, 1.1); for (let i = 0; i < 4; i++) this.swish(1500, 900, 0.05, 0.45, 2, 0.1 + i * 0.085) }
  empty() { this.hit(210, 0.09, 0.16, 'triangle', 150); this.hit(170, 0.12, 0.16, 'triangle', 120, 0.1) }
  /** A rolled-up paper on a doorstep. The one that gets heard the most. */
  thud() {
    this.hit(128, 0.2, 0.95, 'sine', 48); this.hit(228, 0.06, 0.3, 'triangle', 92) // the weight of it
    this.swish(620, 170, 0.1, 1.5, 0.7); this.swish(2600, 900, 0.045, 0.34, 0.8) // the slap
    this.swish(2300, 1200, 0.13, 0.13, 0.7, 0.05); this.hit(90, 0.1, 0.24, 'sine', 50, 0.125) // it settles, and rocks once
  }
  /** Through the letterbox: the flap, the slide, the mat, and a little chime for doing it. */
  letterbox() {
    this.hit(1750, 0.06, 0.13, 'square', 1250); this.hit(2630, 0.09, 0.1, 'triangle', 2400); this.swish(3200, 1500, 0.14, 0.4, 1.2, 0.03)
    this.hit(1400, 0.05, 0.1, 'square', 1050, 0.17); this.hit(2250, 0.1, 0.07, 'triangle', 2100, 0.17); this.hit(120, 0.16, 0.6, 'sine', 55, 0.24)
    this.hit(1046.5, 0.3, 0.09, 'triangle', 1046.5, 0.3); this.hit(1568, 0.42, 0.09, 'triangle', 1568, 0.38)
  }
  glass() {
    this.swish(5200, 2600, 0.2, 1.9, 0.6, 0, 'highpass'); this.hit(2100, 0.05, 0.4, 'square', 900)
    for (let i = 0; i < 16; i++) { const f = 2400 + Math.random() * 4600; this.hit(f, 0.06 + Math.random() * 0.2, 0.17 * (1 - i / 22), 'triangle', f * 0.97, 0.02 + Math.random() * 0.55) }
  }
  rustle() { for (let i = 0; i < 5; i++) this.swish(3200 + Math.random() * 1500, 1700, 0.08, 0.9, 0.9, i * 0.045 + Math.random() * 0.02) }
  /** On the grass, the road or somebody's drive. */
  flop() { this.hit(110, 0.12, 0.45, 'sine', 60); this.swish(900, 350, 0.11, 0.7, 0.8) }
  bundle() { this.swish(900, 2600, 0.13, 0.6, 0.9); for (const [f, t] of [[523, 0], [659, 0.07], [784, 0.14]] as const) this.hit(f, 0.14, 0.12, 'triangle', f, t) }
  bark() { for (const t of [0, 0.24, 0.8, 1.02]) { this.hit(430, 0.11, 0.34, 'sawtooth', 210, t); this.swish(1300, 600, 0.1, 0.5, 1.6, t) } }
  chew() { for (let i = 0; i < 7; i++) this.swish(1900, 900, 0.06, 0.55, 1.4, i * 0.12); this.hit(300, 0.2, 0.1, 'triangle', 420, 0.9) }
  /** A car about to back out: the indicators, then the engine. */
  car() { for (let i = 0; i < 6; i++) this.hit(i % 2 ? 1150 : 1500, 0.02, 0.17, 'square', 900, i * 0.22); this.hit(64, 2.6, 0.34, 'sawtooth', 88, 1.3); this.swish(260, 330, 2.5, 0.4, 1.3, 1.3, 'bandpass', 0.4) }
  ball() { for (let i = 0; i < 4; i++) { this.hit(270, 0.09, 0.4 - i * 0.05, 'sine', 120, i * 0.71); this.swish(1100, 500, 0.04, 0.3, 1, i * 0.71) } this.hit(1150, 0.2, 0.07, 'triangle', 1500, 0.35); this.hit(1500, 0.24, 0.07, 'triangle', 1050, 0.56) }
  crash(kind: Kind) {
    this.hit(190, 0.16, 0.7, 'square', 50); this.swish(1700, 260, 0.32, 1.5, 0.7)
    for (let i = 0; i < 8; i++) { const f = 700 + Math.random() * 1900; this.hit(f, 0.08 + Math.random() * 0.1, 0.12, 'square', f * 0.8, 0.05 + Math.random() * 0.45) }
    for (const t of [0.2, 0.29, 0.38]) this.hit(2217, 0.35, 0.08, 'sine', 2210, t) // his bell
    if (kind === 'bin') for (let i = 0; i < 5; i++) this.hit(330 - i * 24, 0.12, 0.25, 'square', 200, 0.1 + i * 0.09)
    else if (kind === 'lamp') this.hit(587, 1.3, 0.3, 'triangle', 580)
    else if (kind === 'parked') for (let i = 0; i < 6; i++) this.hit(i % 2 ? 740 : 988, 0.16, 0.05, 'square', i % 2 ? 740 : 988, 0.5 + i * 0.17)
    else if (kind === 'hole') this.hit(820, 0.7, 0.2, 'sine', 130)
  }
  /** The paper lands on the mat, opened out. */
  page() { this.swish(500, 2600, 0.34, 0.8, 0.8); this.hit(112, 0.17, 0.45, 'sine', 50, 0.56); this.swish(800, 260, 0.1, 0.9, 0.7, 0.56) }
  /** And away it goes. */
  go() { this.swish(2400, 500, 0.3, 0.7, 0.8); for (const t of [0.24, 0.36]) this.hit(2217, 0.5, 0.11, 'sine', 2210, t); this.hit(3322, 0.4, 0.04, 'sine', 3310, 0.24) }
  best() { [523, 659, 784, 1046.5].forEach((f, i) => { this.hit(f, 0.4, 0.13, 'triangle', f, 0.7 + i * 0.1) }) }
  sacked() { for (const [f, t] of [[392, 0.7], [370, 1], [349, 1.3], [330, 1.6]] as const) this.hit(f, t > 1.5 ? 0.9 : 0.28, 0.17, 'sawtooth', f * (t > 1.5 ? 0.94 : 1), t) }
}
