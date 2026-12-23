import { clamp } from './sim/Noise.ts'

type Way = 'left' | 'right' | 'faster' | 'slower'
const KEYS: Record<string, Way> = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'faster', KeyW: 'faster', ArrowDown: 'slower', KeyS: 'slower' }
/** How far a thumb moves for full steering, in pixels, and how much of that is ignored. */
const REACH = 44
const STILL = 0.16

interface Actions { throw(): void; pause(): void; mute(): void; screenshot(): void; /** The first touch. */ touched(): void }

/** Keys and thumbs. Each key is its own source, so letting go of one never lets go of another. */
export class Input {
  private held = new Set<string>()
  private stick?: { id: number; x: number; y: number }
  private thumb = { x: 0, y: 0 }
  private mark: HTMLElement
  private controller = new AbortController()

  /** `zone` is the part of the screen that thumbs can use: the left half steers, and the right half throws. */
  constructor(zone: HTMLElement, act: Actions) {
    this.mark = zone.querySelector('.stick')!
    const options = { signal: this.controller.signal }
    addEventListener('keydown', e => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (KEYS[e.code]) { this.held.add(e.code); if (!(e.target as Element).closest?.('.scroll')) e.preventDefault() }
      else if (e.repeat) return
      // Space presses whichever button has the focus.
      else if (e.code === 'Space') { if (!(e.target instanceof HTMLButtonElement)) { e.preventDefault(); act.throw() } }
      else if (e.code === 'KeyP' || e.code === 'Escape') act.pause()
      else if (e.code === 'KeyM') act.mute()
      else if (e.code === 'KeyC') act.screenshot()
    }, options)
    addEventListener('keyup', e => this.held.delete(e.code), options)
    addEventListener('blur', () => this.clear(), options)
    addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') act.touched() }, options)

    zone.addEventListener('pointerdown', e => {
      if (e.button) return
      e.preventDefault()
      const box = zone.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top
      if (e.pointerType === 'mouse' || x > box.width / 2 || this.stick) { act.throw(); return }
      try { zone.setPointerCapture(e.pointerId) } catch { /* It has already gone. */ }
      // The stick is wherever the thumb comes down.
      this.stick = { id: e.pointerId, x, y }; this.thumb = { x: 0, y: 0 }
      this.mark.style.left = `${x}px`; this.mark.style.top = `${y}px`; this.mark.classList.add('held'); this.show()
    }, options)
    zone.addEventListener('pointermove', e => {
      const s = this.stick
      if (e.pointerId !== s?.id) return
      const box = zone.getBoundingClientRect(), x = e.clientX - box.left - s.x, y = e.clientY - box.top - s.y, far = Math.hypot(x, y), k = far > REACH ? REACH / far : 1
      this.thumb = { x: x * k / REACH, y: y * k / REACH }
      // It comes along if the thumb wanders, so turning back is always quick.
      if (far > REACH * 1.5) { const pull = 1 - REACH * 1.5 / far; s.x += x * pull; s.y += y * pull; this.mark.style.left = `${s.x}px`; this.mark.style.top = `${s.y}px` }
      this.show()
    }, options)
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) zone.addEventListener(type, e => { if (e.pointerId === this.stick?.id) this.free() }, options)
    zone.addEventListener('contextmenu', e => e.preventDefault(), options)
  }
  private show() { (this.mark.firstElementChild as HTMLElement).style.translate = `${this.thumb.x * REACH}px ${this.thumb.y * REACH}px` }
  private free() { this.stick = undefined; this.thumb = { x: 0, y: 0 }; this.mark.classList.remove('held'); this.mark.style.left = this.mark.style.top = ''; this.show() }
  private pressed(way: Way) { for (const code of this.held) if (KEYS[code] === way) return 1; return 0 }
  /** Nothing near the middle, then smoothly up to 1. */
  private ease(v: number) { return Math.sign(v) * clamp((Math.abs(v) - STILL) / (0.9 - STILL), 0, 1) }
  /** -1 for left, towards the houses, to 1 for right. */
  get steer() { return clamp(this.pressed('right') - this.pressed('left') + this.ease(this.thumb.x), -1, 1) }
  /** -1 for slower to 1 for faster. */
  get push() { return clamp(this.pressed('faster') - this.pressed('slower') - this.ease(this.thumb.y), -1, 1) }
  clear() { this.held.clear(); this.free() }
  dispose() { this.controller.abort() }
}
