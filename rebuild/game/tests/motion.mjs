import assert from 'node:assert/strict'
import { spawn, step, move, radius, gap, boom, dt } from '../motion.mjs'
import { ground, solids, random, shape, landmarks } from '../world.mjs'
import { SPRINT } from '../../../js/core.js'
const { abs, hypot, sin, cos, PI } = Math
const eps = 1e-6
function close(a, b) {
  assert(abs(a - b) < eps, [a, b].join(' ≠ '))
}
for (const [walk, sprint, speed] of [
  [true, false, 1.8],
  [false, false, 7.2],
  [false, true, 7.2 * SPRINT.mul],
]) {
  const p = spawn(530, 245)
  for (let i = 0; i < 180; i++) step(p, -1, 0, walk, sprint, false)
  close(p.speed, speed)
  close(p.st, sprint ? 100 - 1.5 * SPRINT.cost : 100)
  console.log('速度、體力', p.speed.toFixed(3), p.st.toFixed(2))
}
const jump = spawn()
let peak = 0,
  air = 0
for (let i = 0; i < 120; i++) {
  step(jump, 0, 0, false, false, i === 0 || i === 30)
  peak = Math.max(peak, jump.h - 6)
  if (!jump.grounded) air++
}
close(jump.h, 6)
assert.equal(air, 69)
assert(peak > 0.93 && peak < 0.932)
console.log('跳高、滯空', peak, air * dt)
function clear(x, y) {
  return solids.every((o) => gap(x, y, o) >= radius - eps)
}
assert(clear(558, 222))
for (const [name, x, y] of landmarks) {
  assert(
    Array.from({ length: 16 }, (_, i) => clear(x + 8 * cos((i * PI) / 8), y + 8 * sin((i * PI) / 8))).some(
      Boolean,
    ),
    name,
  )
}
const wall = shape(300, 300, 0.08, 50, 4)
const p = spawn(290, 300)
move(p, 20, 8, [wall])
close(p.x, 299.46)
close(p.y, 308)
move(p, -3, 0, [wall])
close(p.x, 296.46)
let hits = 0
for (const o of solids) {
  for (let i = 0; i < 16; i++) {
    const a = (i * PI) / 8 + Math.atan2(o.s, o.c),
      d = o.reach + 1
    const p = spawn(o.x + cos(a) * d, o.y + sin(a) * d)
    if (p.x < 100 || p.x > 624 || p.y < 55 || p.y > 430) continue
    move(p, -2 * d * cos(a), -2 * d * sin(a), [o])
    assert(gap(p.x, p.y, o) >= radius - eps)
    // 穿過中心的射線應停在入射側。
    if (i % 4 === 0) assert((p.x - o.x) * cos(a) + (p.y - o.y) * sin(a) > 0)
    hits++
  }
}
console.log('單體穿越測試', hits)
const road = spawn(541, 245)
for (let i = 0; i < 2200; i++) {
  step(road, -1, 0, false, false, false)
  assert(road.grounded && clear(road.x, road.y))
}
assert(road.x < 420, road.x)
console.log('西門直行', road.x)
const rng = random(284)
let count = 0,
  max = 0,
  up = 0,
  down = 0
for (let n = 0; n < 250; n++) {
  const p = spawn(101 + 522 * rng(), 56 + 373 * rng())
  if (!clear(p.x, p.y)) continue
  const a = 2 * PI * rng()
  for (let i = 0; i < 360; i++) {
    const h = p.h
    step(p, cos(a), sin(a), false, true, false)
    assert(clear(p.x, p.y), JSON.stringify(p))
    close(p.h, ground(p.x, p.y))
    assert(p.grounded)
    max = Math.max(max, abs(p.h - h))
    if (p.h > h) up++
    if (p.h < h) down++
    count++
  }
}
assert(max < 0.06 && up > 10000 && down > 10000)
console.log('全場步數、上坡、下坡、最大單步高差', count, up, down, max)
const cam = spawn(565, 262)
assert(boom(cam, 0, 0, 8) < 4)
close(boom(cam, PI, 0, 5), 5)

// 一公尺網格由出生點作廣度優先搜尋。擴大禁區以涵蓋兩節點之間的掃掠圓。
const width = 625,
  blocked = new Uint8Array(width * 431)
for (const o of solids) {
  const n = o.reach + 1
  for (let y = Math.max(55, Math.ceil(o.y - n)); y <= Math.min(430, o.y + n); y++)
    for (let x = Math.max(100, Math.ceil(o.x - n)); x <= Math.min(624, o.x + n); x++)
      if (gap(x, y, o) < Math.SQRT1_2) blocked[x + y * width] = 1
}
const queue = [558 + 222 * width],
  distance = new Int32Array(blocked.length)
assert(!blocked[queue[0]])
blocked[queue[0]] = 1
const targets = new Map(landmarks.map(([name, x, y]) => [name, { x, y }]))
for (let i = 0; i < queue.length && targets.size; i++) {
  const k = queue[i],
    x = k % width,
    y = Math.floor(k / width)
  for (const [name, t] of targets) {
    const d = hypot(x - t.x, y - t.y)
    if (d <= (name === '郵管站' ? 8.5 : name === '回潮鐘樓' ? 6.5 : name === '巡守哨' ? 4 : 3.5)) {
      console.log(name, distance[k], x, y)
      targets.delete(name)
    }
  }
  for (const next of [k + 1, k - 1, k + width, k - width]) {
    if (next % width < 100 || next < 55 * width || next >= blocked.length || blocked[next]) continue
    distance[next] = distance[k] + 1
    blocked[next] = 1
    queue.push(next)
  }
}
assert.equal(targets.size, 0, [...targets.keys()].join(','))

for (const [x, y] of [
  [0, 0],
  [800, 598],
  [800, 600],
])
  assert(Number.isFinite(ground(x, y)))
const corner = [shape(300, 300, 2, 20, 6), shape(300, 300, 20, 2, 6)]
const trapped = spawn(295, 295)
move(trapped, 10, 10, corner)
close(trapped.x, 298.5)
close(trapped.y, 298.5)
move(trapped, -4, -4, corner)
close(trapped.x, 294.5)
close(trapped.y, 294.5)
// 反覆跳向回潮鐘樓，落地後應能立即走離。
const tower = spawn(565, 245)
for (let i = 0; i < 360; i++) {
  step(tower, 0, 1, false, true, i % 80 === 0)
  assert(tower.y <= 249.5 + eps)
}
for (let i = 0; i < 120; i++) step(tower, 0, -1, false, false, false)
assert(tower.grounded && tower.y < 244)

const direct = spawn()
for (let i = 0; i < 360; i++) {
  step(direct, 0, 1, false, false, false)
  assert(direct.y <= 229.3 + eps)
  if (i === 179) close(direct.y, 229.3)
}
let scans = 0
for (const o of solids.filter((o) =>
  ['P5f', 'P32f', 'A35', 'A38L', 'A38Sf', 'P2f', 'A30', 'A36'].includes(o.id),
)) {
  for (let i = 0; i < 32; i++) {
    const a = (i * PI) / 16,
      dx = cos(a),
      dy = sin(a)
    const m = spawn(o.x + dx * 4, o.y + dy * 4)
    for (let j = 0; j < 80; j++) {
      move(m, -dx * 0.05, -dy * 0.05, [o])
      assert(gap(m.x, m.y, o) >= radius - eps)
    }
    scans++
  }
}
console.log('營火停止點、小道具掃描', direct.y, scans)
