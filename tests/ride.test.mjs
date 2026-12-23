import assert from 'node:assert/strict'
import { availableParallelism } from 'node:os'
import { test } from 'node:test'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { mulberry32 } from '../src/sim/Noise.ts'
import { Round, hired } from '../src/sim/Round.ts'
import { play, solve } from './bots.mjs'

const job = (week, day) => ({ ...hired(), week, day })
if (isMainThread) {
  // Working out 70 perfect rounds is slow, so share them between a few threads.
  test('every day of ten weeks can be ridden without a crash, and every customer reached', { concurrency: true }, async () => {
    const left = Array.from({ length: 70 }, (_, i) => ({ week: 10 - Math.floor(i / 7), day: i % 7 })), wrong = []
    await Promise.all(Array.from({ length: Math.max(1, Math.min(8, availableParallelism() - 2)) }, (_, n, of = Math.max(1, Math.min(8, availableParallelism() - 2))) => new Promise((done, fail) => {
      const worker = new Worker(import.meta.filename, { workerData: left.filter((_, i) => i % of === n) })
      worker.on('message', m => wrong.push(m)); worker.on('error', fail); worker.on('exit', done)
    })))
    assert.deepEqual(wrong, [])
  })

  test('somebody with ordinary reactions usually finishes Monday, and rarely has a perfect Sunday', () => {
    const tries = 40, week = Array.from({ length: 7 }, (_, day) => {
      const sum = { safe: 0, perfect: 0, delivered: 0, hits: {} }
      for (let i = 0; i < tries; i++) {
        const { round } = play(Round, job(1, day), mulberry32(i + 1)), { report } = round.finish()
        sum.safe += !round.crashes.length / tries; sum.perfect += report.perfect / tries; sum.delivered += report.delivered / report.customers / tries
        for (const k of round.crashes) sum.hits[k] = (sum.hits[k] ?? 0) + 1
      }
      return sum
    })
    if (process.env.SHOW) for (const d of week) console.log(JSON.stringify(d))
    const monday = week[0], sunday = week[6]
    assert.ok(monday.safe > 0.6 && monday.delivered > 0.75, `Monday ${JSON.stringify(monday)}`)
    assert.ok(sunday.perfect < 0.1, `Sunday ${JSON.stringify(sunday)}`)
  })
} else for (const { week, day } of workerData) {
  const left = r => r?.job.customers.filter(h => !r.served[h])
  let r = solve(Round, job(week, day))
  // It looks again with more ways to steer before saying that a day is impossible.
  if (!r || left(r).length) r = solve(Round, job(week, day), [-1, -0.5, 0, 0.5, 1].flatMap(steer => [-1, 0, 1].map(push => [steer, push])))
  const missed = left(r)
  if (!r || missed.length || r.crashes.length) parentPort.postMessage({ week, day, missed: missed ?? 'no way through' })
}
