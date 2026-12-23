import type { Job, Report } from '../sim/Round.ts'
import { VACANCY, dateline, money, story, warning } from '../sim/News.ts'
import type { Story } from '../sim/News.ts'
import { DAYS, MONDAY } from '../sim/Street.ts'

const get = (id: string) => document.getElementById(id)!
const write = (id: string, text: string) => { get(id).textContent = text }
const list = (dl: Element, rows: readonly (readonly [string, string])[]) => dl.replaceChildren(...rows.map(([dt, dd]) => { const row = document.createElement('div'), a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = dt; b.textContent = dd; row.append(a, b); return row }))
const change = (n: number) => n ? ` (${n > 0 ? '+' : '−'}${Math.abs(n)})` : ''
export const controls = (touch: boolean) => touch
  ? [['Steer, speed', 'Left thumb'], ['Throw', 'Right thumb']] as const
  : [['Steer', '← →'], ['Faster, slower', '↑ ↓'], ['Throw', 'Space']] as const

/** The Daily Thud. It is ordinary text on a page: the title, the results, tomorrow's briefing and the sack. */
export const FrontPage = {
  /** Before the first round. */
  vacancy(best: number, touch: boolean) {
    this.set(VACANCY, 'Situations vacant', MONDAY, 'Get on your bike', true)
    list(get('ads'), [...(best ? [['Best pay', money(best)] as const] : []), ...controls(touch)])
    get('ads').dataset.size = String(best ? controls(touch).length + 1 : controls(touch).length)
  },
  /** After a round. `next` is tomorrow, if he still has a job. */
  report(r: Report, best: number, record: boolean, next?: Job) {
    this.set(story(r), dateline(r.week, r.day), next?.day ?? MONDAY, next ? `Start ${DAYS[next.day]}` : 'Apply again', false)
    if (!next) write('tag', 'Boy wanted. Starts Monday')
    list(get('ads'), [
      ['Customers', `${r.customers - r.lost + r.gained}${change(r.gained - r.lost)}`],
      ['Pay', `${money(r.pay)}${r.earned > 0 ? ` (+${money(r.earned)})` : ''}`],
      [record ? 'New best' : 'Best pay', money(best)], ['Lives', next ? `${next.lives}${change(next.lives - r.lives)}` : `${r.lives}`],
    ])
    get('ads').dataset.size = '4'
  },
  set(s: Story, date: string, next: number, button: string, title: boolean) {
    write('headline', s.headline); write('story', s.text); write('caption', s.caption); write('date', date)
    get('headline').classList.toggle('long', s.headline.length > 26); get('photo').setAttribute('aria-label', s.caption)
    const w = warning(next); write('tag', title ? 'Monday' : `Tomorrow: ${DAYS[next]}`); write('warning', w.headline); write('advice', w.text); write('go', button)
    get('page').classList.toggle('title', title)
  },
  controls(touch: boolean) { list(document.querySelector('#paused .how')!, touch ? controls(true) : [...controls(false), ['Screenshot', 'C']]) },
}
