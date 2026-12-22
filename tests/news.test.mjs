import assert from 'node:assert/strict'
import { test } from 'node:test'
import { NEW_TODAY, VACANCY, WARNINGS, money, story, warning } from '../src/sim/News.ts'
import { Round, hired } from '../src/sim/Round.ts'
import { MOVES, heavy, layout, things, windy } from '../src/sim/Street.ts'

const DAY = { week: 1, day: 2, customers: 10, delivered: 10, letterboxes: 0, missed: 0, windows: 0, others: 0, crashes: [], strikes: 0, fed: 0, thrown: 10, earned: 100, pay: 300, lost: 0, gained: 0, perfect: false }
const say = extra => story({ ...DAY, ...extra }).headline

test('every possible day gets a headline', () => {
  const kinds = [...new Set(layout(1).map(t => t.kind))].filter(k => k !== 'bundle')
  for (const week of [1, 2, 3]) for (let day = 0; day < 7; day++) for (const windows of [0, 1, 3]) for (const others of [0, 1]) for (const fed of [0, 1]) for (const missed of [0, 1, 2, 7]) for (const crashes of [[], ['bin', 'dog'], ...kinds.map(k => [k])]) for (const sacked of [undefined, 'crashes', 'customers']) {
    const s = story({ ...DAY, week, day, windows, others, fed, missed, crashes, strikes: crashes.length, sacked, lost: missed + windows, perfect: !missed && !windows })
    for (const part of ['headline', 'text', 'caption', 'shot']) assert.ok(s[part] && !/undefined|NaN/.test(s[part]), JSON.stringify(s))
    assert.ok(s.headline.length <= 42, `too long to fit: ${s.headline}`); assert.ok(s.text.length <= 230, `too long to fit: ${s.text}`)
  }
})

test('the most important thing makes the front page', () => {
  assert.equal(say({ sacked: 'crashes', windows: 2, crashes: ['bin'] }), 'Paper boy sacked')
  assert.equal(say({ windows: 2, crashes: ['bin'], fed: 1 }), 'Vandal on two wheels')
  assert.equal(say({ crashes: ['hole'], fed: 1 }), 'Boy found in council hole')
  assert.equal(say({ fed: 1, missed: 1 }), 'Dog enjoys crossword')
  assert.equal(say({ perfect: true, week: 1, day: 2 }), 'Every paper delivered: experts baffled')
  assert.equal(say({ missed: 1 }), 'Local man sees bird')
  assert.match(story({ ...DAY, crashes: ['bin'], strikes: 2 }).text, /One more crash/)
})

test('tomorrow\'s warning is about tomorrow', () => {
  assert.equal(WARNINGS.length, 7)
  for (const [what, day] of Object.entries(NEW_TODAY)) {
    const has = d => what === 'wind' ? windy(d) : what === 'heavy' ? heavy(d) : things(1, d).some(t => t.kind === what)
    assert.ok(has(day), `${what} is there on day ${day}`); if (day) assert.ok(!has(day - 1), `${what} is new on day ${day}`)
  }
  const words = { dog: /dog/i, car: /car|learner/i, hole: /hole/i, ball: /ball/i, bin: /bin/i, wind: /wind/i, heavy: /falls short/i }
  for (const [what, day] of Object.entries(NEW_TODAY)) assert.match(Object.values(warning(day)).join(' '), words[what])
  for (const k of MOVES) assert.ok(k === 'child' || k in NEW_TODAY)
  const r = new Round(hired()); r.job.customers.forEach(h => { r.served[h] = 'step' }); assert.equal(r.finish().next.day, 1)
  assert.ok(VACANCY.headline)
})

test('money', () => { assert.deepEqual([0, 45, 100, 1335].map(money), ['0p', '45p', '£1.00', '£13.35']) })
