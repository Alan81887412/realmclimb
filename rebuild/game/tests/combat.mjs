import assert from 'node:assert/strict'
import { MON, MOVES, MOVESET, DODGES } from '../../../js/core.js'
import { battle, beast, tick, windup, hurt } from '../combat.mjs'
import { spawn, dt, gap } from '../motion.mjs'
import { solids, gavin } from '../world.mjs'

const sword = MOVESET['1h']
const close = (x, y) => assert(Math.abs(x - y) < 1e-7, x + ' ≠ ' + y)
function until(b, condition) {
  for (let i = 0; i < 300; i++) {
    if (condition()) return
    tick(b)
  }
  assert.fail('逾時')
}
function dummy() {
  const w = beast('boar', 420, 213)
  Object.assign(w, { state: 'stagger', stag: 20, immune: 20 })
  return battle(spawn(420, 210), [w], () => 0.99)
}
function check(b, A, dmg) {
  const a = b.p.atk,
    w = b.mobs[0],
    hp = w.hp
  assert.equal(a.A, A)
  until(b, () => a.done)
  close(a.judged, Math.ceil(A.hit / dt - 1e-8) * dt)
  close(a.t, a.judged)
  close(hp - w.hp, dmg)
  assert(b.stop > 0 && w.flash > 0)
  console.log(A.name, a.judged.toFixed(4), dmg)
  until(b, () => !b.p.atk)
  close(a.t, Math.ceil(A.dur / dt - 1e-8) * dt)
}
const combo = dummy()
for (const A of sword.light) {
  tick(combo, { key: 'light' })
  check(combo, A, A.dmg)
}
const heavy = dummy()
tick(heavy, { key: 'heavy', heavy: true })
for (let i = 0; i < 110; i++) tick(heavy, { heavy: true })
tick(heavy)
check(heavy, sword.heavy, 46)
const kick = dummy()
tick(kick, { key: 'light' })
until(kick, () => kick.p.atk.t > 0.12)
tick(kick, { key: 'heavy' })
until(kick, () => kick.p.atk?.code === 10)
check(kick, sword.a2, 9)
for (const kind of ['roll', 'back', 'step']) {
  const b = dummy(),
    p = b.p
  if (kind === 'step') p.lock = b.mobs[0]
  tick(b, { key: 'dodge', ix: kind === 'back' ? 0 : 1 })
  assert.equal(p.dodge.kind, kind)
  until(b, () => !p.dodge)
  close(Math.hypot(p.x - 420, p.y - 210), DODGES[kind].dist)
}
for (const grade of ['perfect', 'parry', 'block', 'broken']) {
  const b = dummy(),
    p = b.p,
    w = b.mobs[0]
  w.M = MOVES[grade === 'broken' ? 'boar_charge' : 'boar_spin']
  tick(b, grade === 'perfect' ? { key: 'dodge' } : { guard: true })
  if (['block', 'broken'].includes(grade)) p.guardT = 1
  hurt(b, w)
  assert.equal(b.events[0].grade, grade)
  if (grade === 'broken') assert(p.stun && p.st === 0)
  if (p.cwin) {
    close(p.hp, 120)
    close(p.cwin, 1.2)
    tick(b, { key: 'light' })
    until(b, () => p.atk)
    assert.equal(p.atk.A.name, '反擊')
    until(b, () => p.atk.done)
    close(w.hp, 112)
  }
}
for (const type of ['wolf', 'boar']) {
  const w = beast(type, 420, 215),
    b = battle(spawn(420, 210), [w])
  tick(b)
  assert.equal(w.state, type === 'wolf' ? 'wind' : 'idle')
  for (const id of MON[type].moves)
    for (const ratio of [1, 0.25]) {
      w.hp = w.max * ratio
      w.enr = false
      windup(w, MOVES[id], b.p)
      assert(w.wind >= 0.4)
      if (ratio === 1) close(w.wind, MOVES[id].wind)
    }
}
// 以實際場景物件阻擋，逐步確認沒有越過中心或進入輪廓，且確實抵達接觸面。
const wall = solids.find((o) => o.id === 'WL1f' && o.x === 488 && o.y === 224)
const tree = solids.find(
  (o) => o.x > 410 && o.x < 460 && o.r === 0.42 && solids.every((k) => k === o || gap(o.x, o.y, k) > 7),
)
let cases = 0
for (const o of [wall, tree, gavin]) {
  const dir = o === gavin ? -1 : 1,
    x = o.x - dir * 4,
    y = o.y
  for (const id of ['light', 'dodge', 'wolf_bite', 'wolf_leap', 'boar_charge']) {
    const mob = id.includes('_'),
      w = mob ? beast(id.split('_')[0], x, y) : null
    const p = spawn(mob ? o.x + dir * 4 : x, y),
      b = battle(p, w ? [w] : [])
    const a = w || p,
      r = w ? w.r : 0.5
    p.facing = (dir * Math.PI) / 2
    p.cwin = 1.2
    if (w) {
      w.target = true
      windup(w, MOVES[id], p)
    }
    for (let i = 0; i < 180; i++) {
      tick(b, i || mob ? {} : { key: id, ix: dir })
      assert((o.x - a.x) * dir > 0 && gap(a.x, a.y, o) >= r - 1e-7, id)
      if (w) {
        close(p.x, o.x + dir * 4)
        close(p.hp, 120)
      }
      if (w?.state === 'recover') break
    }
    close(gap(a.x, a.y, o), r)
    cases++
  }
}
console.log('阻擋測試', cases)
// 讓衝撞確實接觸無敵中的玩家。排除命中擊退，角色必須保持原位。
for (const id of ['wolf_bite', 'wolf_leap', 'boar_charge']) {
  const w = beast(id.split('_')[0], 420, 210),
    p = spawn(420, 216),
    b = battle(p, [w])
  w.target = true
  p.iframe = 5
  windup(w, MOVES[id], p)
  until(b, () => w.state === 'recover')
  assert(w.judged && w.tag)
  close(p.x, 420)
  close(p.y, 216)
}
// 狼群會喚醒同伴，且只有一頭狼可以處於預備或出招狀態。
const pack = battle(spawn(420, 210), [beast('wolf', 420, 216, 1), beast('wolf', 424, 215, 1)], () => 0.7)
for (let i = 0; i < 500; i++) {
  tick(pack)
  assert(pack.mobs.every((w) => w.target))
  assert(pack.mobs.filter((w) => ['wind', 'strike'].includes(w.state)).length <= 1)
}
