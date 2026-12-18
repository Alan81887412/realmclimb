import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'

const src = readFileSync(new URL('../../combat/combat.js', import.meta.url), 'utf8')
function section(a, b) {
  const start = src.indexOf(a),
    end = src.indexOf(b, start)
  assert.ok(start >= 0 && end > start)
  return src.slice(start, end)
}
test('剛收到仇恨時，目標離開、死亡或主控找不到目標都不能卡在遊走', () => {
  const world = { window: {}, P: { X: 0, Y: 0 }, CB: {}, mobFlash() {}, CAPS: {}, mobCry() {}, mobVoice() {} }
  const step = runInNewContext(section('function cbMob(m,dt)', 'function mobHits(') + ';cbMob', world)
  for (const sp of ['wolf', 'boar', 'deer', 'lynx']) {
    for (const gap of [44.99, 45, 110]) {
      const m = {
        sp,
        X: gap,
        Y: 0,
        cb: {
          agg: true,
          st: 'roam',
          capW: 0,
          capT: 10,
          immune: 0,
          mcd: {},
          timid: sp === 'deer',
          startled: sp === 'deer',
        },
      }
      assert.equal(step(m, 1 / 30), gap < 45)
      assert.equal(m.cb.agg, gap < 45)
      assert.equal(m.cb.st, gap < 45 ? 'chase' : 'roam')
    }
  }
  const m = {
    X: 2,
    Y: 0,
    cb: { agg: true, st: 'roam', capW: 0, capT: 10, immune: 0, mcd: {}, hostile: true, aggro: 8 },
  }
  world.CB.dead = true
  assert.equal(step(m, 1 / 30), false)
  world.CB.dead = false
  m.net = { target: () => null }
  m.cb.agg = true
  assert.equal(step(m, 1 / 30), false)
  m.net.target = () => ({ X: 5, Y: 0, remote: true })
  assert.equal(step(m, 1 / 30), true)
})

test('進場前三秒的第一次警戒音不被當成重複播放', () => {
  let now = 0
  const events = []
  const cry = runInNewContext(section('const CRY_T=', 'function mobWind(') + ';mobCry', {
    P: { X: 0, Y: 0 },
    GMON: {},
    performance: { now: () => now },
    rca: (key) => events.push(key),
  })
  for (now of [0, 1, 2999, 3000]) cry({ X: 5, Y: 0, sp: 'wolf' })
  assert.deepEqual(events, ['growl/wolf', 'growl/wolf'])
})

test('窄縫不能轉身或後退時，沿唯一可走的正前方離開', () => {
  const page = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8')
  const choose = runInNewContext(
    page.slice(page.indexOf('function roamTarget('), page.indexOf('function stepMobs(')) + ';roamTarget',
    {
      P: { X: 10, Y: 10 },
      waterAt: () => -1,
      mobSupport: () => 0,
      slopeAt: () => 0,
      mobFree: (x, y, m, h) => h === 0 && x === 0 && y >= 0,
    },
  )
  const m = { X: 0, Y: 0, r: 1, head: 0, turnBlocked: true, avoid: true }
  assert.equal(choose(m, true), true)
  assert.deepEqual([m.tx, m.ty, m.turnBlocked, m.avoid], [0, 3, false, false])
})
