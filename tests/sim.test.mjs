import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mulberry32 } from '../src/sim/Noise.ts'
import { LIVES, PAY, Round, TUNE, fly, hired, houseAt } from '../src/sim/Round.ts'
import { HOUSES, LEFT, MOVES, RIGHT, SUNDAY, layout, things } from '../src/sim/Street.ts'
const job = (week, day, extra) => ({ ...hired(), week, day, ...extra })

/** 20,000 throws at a door by somebody whose timing is 0.09 s out and who is 0.25 m from where they meant to be. */
function throwing(x, v, vx = TUNE.throw) {
  const random = mulberry32(3), g = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(Math.PI * 2 * random()), n = 20000, door = HOUSES[2].door
  // In the air until it meets the wall or the ground.
  const lead = v * Math.min((x + 6) / vx, 0.8), count = { good: 0, letterbox: 0, window: 0, garden: 0 }
  for (let i = 0; i < n; i++) {
    const p = { s: door - lead + g() * 0.09 * v + g() * 0.25, x: x + g() * 0.25, h: TUNE.hand, vs: v, vx: -vx, vh: TUNE.lift, blow: 0, t: 0 }
    let fate; while (!fate) fate = fly(p)
    if (fate === 'step' || fate === 'letterbox') count.good++
    if (fate in count) count[fate]++
  }
  return Object.fromEntries(Object.entries(count).map(([k, c]) => [k, c / n * 100]))
}
const near = (value, want, by, what) => assert.ok(Math.abs(value - want) <= by, `${what}: ${value.toFixed(1)}%, expected ${want}%`)

test('a throw lands where the plan says, at every speed', () => {
  for (const [v, early] of [[TUNE.slow, 2.8], [TUNE.cruise, 4.8], [TUNE.fast, 7.1]]) {
    const p = { s: 0, x: 2.5, h: TUNE.hand, vs: v, vx: -TUNE.throw, vh: TUNE.lift, blow: 0, t: 0 }
    while (!fly(p));
    assert.ok(Math.abs(p.s - early) < 0.25, `${v} m/s: ${p.s}`)
  }
  let r = throwing(-1, TUNE.cruise); near(r.good, 97, 2, 'pavement, cruising'); near(r.letterbox, 63, 4, 'pavement, cruising, letterbox')
  r = throwing(-1, TUNE.fast); near(r.good, 85, 4, 'pavement, fast'); near(r.letterbox, 46, 4, 'pavement, fast, letterbox'); near(r.window, 4, 1.5, 'windows')
  r = throwing(1.5, TUNE.cruise); near(r.good, 97, 3, 'near half, cruising')
  r = throwing(1.5, TUNE.fast); near(r.good, 86, 4, 'near half, fast')
  assert.ok(throwing(-1, TUNE.slow).good > 99, 'slow is easiest')
  near(throwing(4, TUNE.cruise).good, 67, 6, '4 m out'); r = throwing(5, TUNE.cruise); near(r.good, 0, 1, '5 m out'); assert.ok(r.garden > 80, 'it lands in the garden')
})

test('the wind carries a paper up to 1.5 m, and Sunday\'s falls 1.5 m short', () => {
  const land = (vx, blow) => { const p = { s: 0, x: 4, h: TUNE.hand, vs: 0, vx: -vx, vh: TUNE.lift, blow, t: 0 }; while (!fly(p)); return p }
  assert.ok(Math.abs(land(TUNE.throw, 2 * TUNE.wind / TUNE.air ** 2).s - 1.5) < 0.1)
  assert.ok(Math.abs(land(TUNE.heavy, 0).x - land(TUNE.throw, 0).x - 1.5) < 0.15)
  assert.equal(new Round(job(1, SUNDAY)).bag, 6)
})

test('everybody gets the same week, and it all fits', () => {
  for (let week = 1; week <= 10; week++) {
    assert.deepEqual(layout(week), layout(week))
    const all = layout(week), count = kind => all.filter(t => t.kind === kind).length
    for (const [kind, first, most] of [['hole', 2, 3], ['car', 3, 4], ['dog', 2, 3], ['ball', 3, 4]]) assert.equal(count(kind), Math.min(most, first + week - 1), `${kind} in week ${week}`)
    for (let day = 1; day < 7; day++) assert.ok(things(week, day).length > things(week, day - 1).length || day === 4, `day ${day} adds something`)
  }
  const first = kind => Math.min(...layout(1).filter(t => t.kind === kind).map(t => t.day))
  assert.deepEqual(['bin', 'dog', 'car', 'hole', 'ball'].map(first), [0, 1, 2, 3, 5])
})

test('nothing that moves can reach him within 1.5 seconds of being noticed', () => {
  let met = 0
  for (const week of [1, 4, 10]) for (const day of [1, 2, 5, 6]) for (const push of [-1, 0, 1]) for (let x = LEFT; x <= RIGHT; x += 0.62) for (const late of [false, true]) {
    const r = new Round(job(week, day)), seen = new Map()
    r.x = x
    while (!r.over) {
      r.grace = 0; r.crashes.length = 0; r.down = 0 // carry straight on, to meet everything
      const moving = r.things.filter(t => MOVES.has(t.kind) && t.t >= 0 && !t.hit)
      for (const e of r.step(0, late && moving.length ? 1 : push)) {
        if (e.type === 'notice') seen.set(e.thing, r.time)
        else if (e.type === 'crash' && MOVES.has(e.thing.kind)) { met++; assert.ok(r.time - seen.get(e.thing) >= TUNE.warning, `${e.thing.kind} after ${r.time - seen.get(e.thing)}`) }
      }
      r.things.forEach(t => { if (!MOVES.has(t.kind)) t.hit = true })
    }
  }
  assert.ok(met > 100, `only met ${met}`)
})

test('a dog can be outrun, and stops for a paper', () => {
  const ride = (push, feed) => {
    const r = new Round(job(1, 1)), out = []
    r.things = r.things.filter(t => t.kind === 'dog')
    while (!r.over) { const [dog] = r.things, a = r.aim(); out.push(...r.step(0, dog.t >= 0 ? push : 0, feed && dog.t >= 0 && !r.thrown && Math.abs(a.paper.s - 1.4 - dog.s) < 0.3).map(e => e.type + (e.fate ?? ''))) }
    return out
  }
  assert.ok(ride(0, false).includes('crash'), 'cruising is too slow'); assert.ok(!ride(1, false).includes('crash'), 'full speed is enough')
  const fed = ride(0, true); assert.ok(fed.includes('paperdog') && !fed.includes('crash'))
})

test('pay, customers and the sack', () => {
  const end = (day, change, extra) => { const r = new Round(job(1, day, extra)); change(r); return r.finish() }
  const all = r => r.job.customers.forEach(h => { r.served[h] = 'step' })
  let d = end(0, all); assert.ok(d.report.perfect); assert.equal(d.next.customers.length, 11); assert.equal(d.next.day, 1)
  d = end(0, r => { all(r); r.served[0] = '' }); assert.ok(!d.next.customers.includes(0)); assert.equal(d.next.customers.length, 9); assert.equal(d.report.missed, 1)
  d = end(0, r => { all(r); r.smashed[2] = true }); assert.ok(!d.next.customers.includes(2)); assert.equal(d.report.windows, 1)
  d = end(0, r => { all(r); r.smashed[1] = true }); assert.ok(d.report.perfect); assert.equal(d.report.others, 1)
  d = end(6, all); assert.deepEqual([d.next.week, d.next.day], [2, 0])
  d = end(3, r => { all(r); r.crashes.push('bin') }, { lives: 1 }); assert.equal(d.report.sacked, 'crashes'); assert.equal(d.next, undefined)
  assert.equal(end(3, () => {}).report.sacked, 'customers')
  assert.equal(end(0, r => { r.earned = -50 }).report.pay, 0)

  // Real throws, from the pavement: early enough for the letterbox, then again for nothing, then through a window.
  const r = new Round(job(1, 0)), out = []
  r.things = []; r.s = HOUSES[0].door - 12
  while (r.s < 40) { const a = r.aim(), h = HOUSES[a.house], w = a.house === 2 ? h.window : h.door; out.push(...r.step(0, 0, a.house !== 1 && r.papers > 7 && Math.abs(a.paper.s - w) < 0.06).filter(e => e.type === 'paper')) }
  assert.deepEqual(out.map(e => [e.house, e.fate, e.pay]), [[0, 'letterbox', PAY.letterbox], [2, 'window', PAY.window]])
  assert.equal(houseAt(HOUSES[7].door), 7)
})

test('every morning brings another life', () => {
  const next = (day, lives, ...crashes) => { const r = new Round(job(1, day, { lives })); r.served.fill('step'); r.crashes.push(...crashes); return r.finish().next.lives }
  assert.equal(hired().lives, LIVES)
  assert.equal(next(0, 3), 4); assert.equal(next(1, 4, 'bin'), 4); assert.equal(next(2, 3, 'bin', 'dog'), 2)
  assert.equal(next(6, 5), 6); assert.equal(next(6, 1), LIVES, 'a new week starts with at least three')
})

test('it ends when the lives run out', () => {
  const r = new Round(job(1, 0, { lives: 2 })); const seen = []
  r.things = r.things.filter(t => t.kind === 'bin').slice(0, 2)
  while (!r.over) { const next = r.things.find(t => !t.hit); seen.push(...r.step(next ? Math.sign(next.x - r.x) * Math.min(1, Math.abs(next.x - r.x) * 4) : 0, 0).map(e => e.type)) }
  assert.equal(seen.filter(t => t === 'crash').length, 2); assert.equal(r.finish().report.sacked, 'crashes')
})
