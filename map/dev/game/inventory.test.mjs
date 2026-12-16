// 背包、金幣、整備、買賣、掉落（照本體 js/arsenal.js、js/game.js 的數值）
import test from 'node:test'
import assert from 'node:assert/strict'
import { createInventory, sellable } from './inventory.mjs'
import { rollKill, grant } from './loot.mjs'

const mem = () => ({ d: {}, getItem(k) { return this.d[k] ?? null }, setItem(k, v) { this.d[k] = v } })

test('擊殺掉落照本體公式：金幣範圍、菁英 6 倍、等級加成、幸運', () => {
  const lo = rollKill('wolf', 1, false, 1, () => 0), hi = rollKill('wolf', 1, false, 1, () => 0.999999)
  assert.equal(lo.gold, 3)
  assert.equal(hi.gold, 7)
  assert.deepEqual(lo.items.map((q) => q[0]), ['pelt_wolf', 'meat'])
  assert.equal(hi.items.length, 0)
  assert.equal(rollKill('boar', 3, false, 1, () => 0).gold, Math.round(2 * 1.3))
  assert.equal(rollKill('lynx', 1, true, 1, () => 0).gold, 60) // 夜鉤猞＝本體 tiger 菁英：10×6
  assert.equal(rollKill('digger', 1, false), null) // 掘獸沒驗收，不掉
})

test('擊殺直接入袋：金幣與素材進背包，放不下的回傳留在地上', () => {
  const inv = createInventory({ store: mem() })
  const r = grant(inv, 5, [['pelt_wolf', 1], ['meat', 1]])
  assert.equal(inv.P.gold, 5)
  assert.equal(inv.count('pelt_wolf'), 1)
  assert.equal(inv.count('meat'), 1)
  assert.deepEqual(r.left, [])
  inv.P.inv.meat = 9999 // 塞滿（攜帶上限 9999）
  const f = grant(inv, 3, [['pelt_wolf', 1], ['meat', 1]])
  assert.equal(inv.P.gold, 8)
  assert.deepEqual(f.got, [['pelt_wolf', 1]])
  assert.deepEqual(f.left, [['meat', 1]])
})

test('整備一階、獸飾、買賣與存讀檔', () => {
  const store = mem()
  const inv = createInventory({ store, heal: (f, d, b, u, done) => (done && done(), true) })
  assert.equal(inv.weapon().t, 0)
  inv.gain(500, [['pelt_wolf', 3], ['tusk', 3], ['meat', 2]])
  const I = inv.upgradeInfo()
  assert.equal(I.fee, 60)
  assert.equal(I.why, '')
  assert.ok(inv.upgrade())
  assert.equal(inv.P.gold, 440)
  assert.equal(inv.gear.dmg, 1.06)
  assert.ok(inv.makeCharm('charm_tusk'))
  assert.equal(inv.P.gold, 410)
  assert.equal(createInventory({ store }).count('charm_tusk'), 1) // 做完獸飾立刻存檔（Codex #100）
  assert.equal(inv.setCharmCheck('charm_tusk'), '要整備到二階「鑲牙」才有獸飾格')
  assert.ok(inv.buy('potion'))
  assert.equal(inv.P.gold, 370)
  assert.deepEqual(sellable(inv.P), ['meat'])
  assert.ok(inv.sell('meat', true))
  assert.equal(inv.P.gold, 376)
  const again = createInventory({ store })
  assert.equal(again.weapon().t, 1)
  assert.equal(again.P.gold, 376)
  assert.equal(again.gear.dmg, 1.06)
})

test('回復道具冷卻與倒下掉金幣（5 分鐘內不重複）', () => {
  let t = 1e6
  const inv = createInventory({ store: mem(), now: () => t, heal: (f, d, b, u, done) => (done && done(), true) })
  inv.gain(1000, [['potion', 2]])
  assert.equal(inv.use('potion', 1), false) // 生命已滿
  assert.ok(inv.use('potion', 0.5))
  assert.equal(inv.use('potion', 0.5), false)
  t += 15000 // 12-16 晚 治療藥水冷卻 15 秒
  assert.ok(inv.use('potion', 0.5))
  assert.equal(inv.died(10, 20), 30)
  assert.equal(inv.P.gold, 970)
  assert.equal(inv.died(10, 20), 0)
  assert.equal(inv.bagCheck(15, 20), 0)
  assert.equal(inv.bagCheck(10.5, 20), 30)
  assert.equal(inv.P.gold, 1000)
})

test('12-16 晚 速效藥水：立刻回、不會被打斷、冷卻和治療藥水分開', () => {
  let t = 1e6
  const calls = []
  const inv = createInventory({ store: mem(), now: () => t, heal: (f, d, b, u, done) => (calls.push([f, u, b]), done && done(), true) })
  inv.gain(1000, [['qpot', 2], ['potion', 1]])
  assert.ok(inv.use('qpot', 0.5))
  assert.deepEqual(calls[0], [0.25, 0, false])
  assert.equal(inv.use('qpot', 0.5), false) // 冷卻中
  assert.ok(inv.use('potion', 0.5)) // 冷卻各算各的
  assert.deepEqual(calls[1], [0.6, 1, false])
  t += 10000
  assert.ok(inv.use('qpot', 0.5))
  assert.equal(inv.count('qpot'), 0)
})
