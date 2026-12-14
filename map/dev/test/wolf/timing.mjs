import assert from 'node:assert/strict'
import { clock, crossed, clipTime } from '../../animation/timing.mjs'
import { Motion, leapProgress } from '../../animation/root_motion.mjs'
const close = (x, y) => assert(Math.abs(x - y) < 1e-7, x + ' ≠ ' + y)
for (const fps of [30, 60, 90, 120, 144]) {
  const c = clock(),
    p = { X: 0, Y: 0 },
    a = new Motion(p, (p, x, y) => {
      p.X = x
      p.Y = y
    })
  let hits = 0
  for (let i = 0; i < fps; i++)
    c.advance(1 / fps, (dt, k) => {
      const t = k * dt
      a.advance(leapProgress((k - 1) / 60), leapProgress(k / 60), 10, 0, dt)
      if (crossed((k - 1) * dt, t, 0.22)) hits++
    })
  close(p.Y, 10)
  assert.equal(hits, 1)
  assert.equal(c.index, 120)
}
let last = 0
for (let i = 0; i <= 380; i++) {
  const t = clipTime(i / 1000, 0.38, 0.15, 0.7, 0.333)
  assert(t >= last - 1e-9)
  last = t
  if (i === 150) close(t, 0.333)
}
close(last, 0.7)
const p = { X: 0, Y: 0 },
  a = new Motion(p, (p, x, y) => (p.Y = Math.min(3, y)))
a.advance(0, 0.5, 10, 0, 0.25)
a.advance(0.5, 1, 10, 0, 0.25)
assert(a.blocked)
close(p.Y, 3)
console.log('五種顯示幀率、事件跨格、命中與末格、位移受阻通過')
