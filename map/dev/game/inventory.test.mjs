// 背包、金幣、整備、買賣、掉落（照本體 js/arsenal.js、js/game.js 的數值）
import test from 'node:test'
import assert from 'node:assert/strict'
import { createInventory, sellable } from './inventory.mjs'
import { rollKill, grant } from './loot.mjs'

const mem = () => ({ d: {}, getItem(k) { return this.d[k] ?? null }, setItem(k, v) { this.d[k] = v } })

test('擊殺掉落照本體公式×試玩版金幣 1.5 倍：金幣範圍、菁英 6 倍、等級加成、幸運', () => {
  const lo = rollKill('wolf', 1, false, 1, () => 0), hi = rollKill('wolf', 1, false, 1, () => 0.999999)
  assert.equal(lo.gold, Math.round(3 * 1.5))
  assert.equal(hi.gold, 10) // (3＋0.999999×4)×1.5＝10.49…
  assert.deepEqual(lo.items.map((q) => q[0]), ['pelt_wolf', 'meat'])
  assert.equal(hi.items.length, 0)
  assert.equal(rollKill('boar', 3, false, 1, () => 0).gold, Math.round(2 * 1.3 * 1.5))
  assert.equal(rollKill('lynx', 1, true, 1, () => 0).gold, 90) // 夜鉤猞＝本體 tiger 菁英：10×6×1.5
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

test('脫戰先吃肉，共用冷卻時仍可用速效藥水，兩組都在冷卻時不提示可用', () => {
  let t = 1e6, combat = false
  const inv = createInventory({ store: mem(), now: () => t, inCombat: () => combat })
  inv.gain(0, [['meat', 2], ['potion', 2], ['qpot', 2]])
  assert.equal(inv.quickId(), 'meat')
  assert.ok(inv.quick(0.2))
  assert.equal(inv.quickId(), 'qpot')
  assert.ok(inv.quick(0.4))
  assert.equal(inv.count('meat'), 1)
  assert.equal(inv.count('qpot'), 1)
  assert.equal(inv.quickId(), '')
  assert.equal(inv.quick(0.6), false)
  assert.match(inv.msgs.at(-1).text, /冷卻中/)
  t += 10000
  combat = true
  assert.equal(inv.quickId(), 'qpot')
  assert.ok(inv.quick(0.2))
  assert.equal(inv.quickId(), 'potion')
  assert.ok(inv.quick(0.5))
  assert.equal(inv.quickId(), '')
})

test('治療藥水冷卻時可改用速效，只有速效在冷卻時顯示剩餘時間', () => {
  let t = 1e6
  const inv = createInventory({ store: mem(), now: () => t })
  inv.gain(0, [['potion', 2], ['qpot', 2]])
  assert.equal(inv.quickId(), 'potion')
  assert.ok(inv.quick(0.2))
  assert.equal(inv.quickId(), 'qpot')
  assert.ok(inv.quick(0.3))
  t += 10000
  assert.equal(inv.potLeft(), 5)
  assert.equal(inv.quickId(), 'qpot')
  const only = createInventory({ store: mem(), now: () => t })
  only.gain(0, [['qpot', 2]])
  assert.ok(only.quick(0.2))
  t += 2000
  assert.equal(only.quick(0.5), false)
  assert.match(only.msgs.at(-1).text, /速效藥水冷卻中，還剩 8 秒/)
})

test('單手劍各自整備與獸飾、劍有基礎傷害、限購、換裝、存讀檔', () => {
  const store = mem()
  store.d.rc_inv = JSON.stringify({ v: 2, gold: 59, h6: { w: [[0, 2, 1, 0, 0]], td: 6 } })
  let combat = false, tint
  const inv = createInventory({ store, inCombat: () => combat, onStyle: v => { tint = v } })
  assert.equal(tint, 0xffffff)
  const before = inv.weapon()
  assert.ok(before.c)
  assert.equal(before.t, 2)
  assert.equal(before.base, 0)
  assert.equal(inv.buySword('steel'), false)
  assert.equal(inv.buySword('plain'), false)
  assert.equal(inv.equipSword('steel'), false)
  inv.gain(121)
  assert.ok(inv.buySword('steel'))
  assert.equal(inv.buySword('steel'), false)
  assert.equal(inv.P.gold, 120)
  assert.ok(inv.buySword('copper'))
  assert.equal(inv.P.gold, 0)
  assert.equal(inv.P.style, 'plain')
  combat = true
  assert.equal(inv.equipSword('steel'), false)
  combat = false
  assert.ok(inv.equipSword('steel'))
  assert.equal(tint, 0x65c3e8)
  // 新劍零階、沒有獸飾，原劍的階級與獸飾留在原劍上
  assert.equal(inv.weapon().t, 0)
  assert.equal(inv.weapon().c, '')
  assert.equal(inv.weapon('plain').t, 2)
  assert.ok(Math.abs(inv.gear.dmg - 1.10) < 1e-9)
  assert.ok(inv.equipSword('copper'))
  assert.equal(tint, 0xff8154)
  assert.ok(Math.abs(inv.gear.dmg - 1.18) < 1e-9)
  const again = createInventory({ store })
  assert.equal(again.P.style, 'copper')
  assert.deepEqual(again.P.swords, ['steel', 'copper'])
  assert.equal(again.weapon().t, 0)
  assert.equal(again.P.td, 6)
  assert.ok(again.equipSword('plain'))
  assert.deepEqual(again.weapon(), before)
  for (const style of ['copper', 'unknown', ['steel'], null]) {
    store.d.rc_inv = JSON.stringify({ v: 2, h6: { w: [[0, 0, 0, 0, 0], [1, 0, 0, 0, 0]] }, style })
    const loaded = createInventory({ store })
    assert.deepEqual(loaded.P.swords, ['steel'])
    assert.equal(loaded.P.style, 'plain')
  }
})

test('舊存檔（三把共用階級）轉成每把各自：共用的階級與獸飾歸手上那把', () => {
  const store = mem()
  store.d.rc_inv = JSON.stringify({ v: 1, gold: 5, h6: { w: [[0, 2, 1, 0, 0]], td: 6 }, swords: ['steel', 'copper'], style: 'steel' })
  const inv = createInventory({ store })
  assert.equal(inv.P.style, 'steel')
  assert.equal(inv.weapon().t, 2)
  assert.ok(inv.weapon().c)
  assert.equal(inv.weapon('plain').t, 0)
  assert.equal(inv.weapon('copper').t, 0)
  assert.deepEqual(inv.P.swords, ['steel', 'copper'])
  // 沒買過別把劍的舊存檔：原劍照舊
  store.d.rc_inv = JSON.stringify({ gold: 5, h6: { w: [[0, 1, 0, 0, 0]], td: 2 } })
  const plain = createInventory({ store })
  assert.equal(plain.P.style, 'plain')
  assert.equal(plain.weapon().t, 1)
  assert.deepEqual(plain.P.swords, [])
})

test('熔掉不用的劍：每種素材隨機返還 10%～50%、獸飾放回背包，拿在手上與唯一的劍不能熔', () => {
  const store = mem()
  store.d.rc_inv = JSON.stringify({ v: 2, gold: 0, h6: { w: [[0, 2, 3, 0, 0], [1, 0, 0, 0, 0]], td: 6 } })
  const inv = createInventory({ store, rand: () => 0.5 })  // 返還比例 10% + 40% × 0.5 = 30%
  assert.equal(inv.meltCheck('plain'), '拿在手上的不能熔，先換成別把')
  assert.equal(inv.meltCheck('copper'), '沒有這把劍')
  assert.ok(inv.equipSword('steel'))
  // 原劍一階（鹿皮或狼皮×3、獠牙×1）＋二階（狼皮×2、獠牙×2、鐵礦×3）→ 狼皮 5、獠牙 3、鐵礦 3
  // 預覽是可能拿回的範圍（10%～50%，捨去、至少 1）；實際按 30% 返還：狼皮 1、獠牙 1、鐵礦 1
  assert.deepEqual(inv.meltBack('plain'), { pelt_wolf: [1, 2], tusk: [1, 1], ore_iron: [1, 1] })
  const charm = inv.weapon('plain').c
  assert.ok(inv.melt('plain'))
  assert.equal(inv.count('pelt_wolf'), 1)
  assert.equal(inv.count('tusk'), 1)
  assert.equal(inv.count('ore_iron'), 1)
  assert.equal(inv.count(charm), 1)
  assert.equal(inv.owns('plain'), false)
  assert.equal(inv.meltCheck('steel'), '拿在手上的不能熔，先換成別把')
  assert.equal(inv.equipSword('plain'), false)
  // 做過的階在別把再做，素材減半的規則照舊（td 不因熔掉而清掉）
  assert.equal(inv.P.td, 6)
  const again = createInventory({ store })
  assert.equal(again.owns('plain'), false)
  assert.equal(again.P.style, 'steel')
})

test('鹿皮照本體 45% 邊界，披肩不能從一般商店買到', () => {
  const pelt = n => rollKill('deer', 1, false, 1, () => n).items.some(([id]) => id === 'pelt_deer')
  assert.ok(pelt(.44999))
  assert.equal(pelt(.45), false)
  const inv = createInventory({ store: mem() })
  inv.gain(100, [['pelt_wolf', 4], ['pelt_deer', 2]])
  assert.equal(inv.buy('cloak_wolf'), false)
  assert.equal(inv.P.gold, 100)
  assert.equal(inv.gear.dr, 0)
})

test('狩獵野鹿與訂做狼皮披肩：本體掉落、缺料、費用、唯一、換裝與讀檔', () => {
  const drops = n => rollKill('deer', 1, false, 1, () => n).items.map(([id]) => id)
  assert.deepEqual(drops(.1399), ['meat', 'pelt_deer', 'antler'])
  assert.deepEqual(drops(.14), ['meat', 'pelt_deer'])
  assert.deepEqual(drops(.8), [])
  const store = mem(), inv = createInventory({ store })
  inv.gain(40, [['pelt_wolf', 4], ['pelt_deer', 1]])
  assert.equal(inv.makeCloak('cloak_wolf'), false)
  assert.equal(inv.P.gold, 40)
  inv.gain(0, [['pelt_deer', 1]])
  assert.equal(inv.makeCloak('cloak_bear'), false)
  assert.equal(inv.cloakCheck('cloak_wolf'), '')
  assert.equal(inv.makeCloak('cloak_wolf'), true)
  assert.deepEqual(inv.P.inv, { cloak_wolf: 1 })
  assert.equal(inv.P.gold, 0)
  assert.equal(inv.gear.dr, .04)
  const next = createInventory({ store })
  assert.equal(next.P.cloak, 'cloak_wolf')
  assert.equal(next.gear.dr, .04)
  next.gain(40, [['pelt_wolf', 4], ['pelt_deer', 2]])
  assert.equal(next.makeCloak('cloak_wolf'), false)
  assert.equal(next.P.gold, 40)
  assert.equal(next.use('cloak_wolf'), true)
  assert.equal(next.gear.dr, 0)
})

test('四張狼皮能抽到預覽上限，背包放不下時不熔劍、不吞獸飾', () => {
  const store = mem()
  store.d.rc_inv = JSON.stringify({ v: 2, gold: 10, inv: { charm_tusk: 9999 }, h6: { w: [[0, 2, 1, 0, 1], [1, 2, 0, 0, 0]] } })
  const inv = createInventory({ store, rand: () => .999999 })
  assert.equal(inv.removeCharm(), false)
  assert.equal(inv.P.gold, 10)
  assert.ok(inv.equipSword('steel'))
  assert.equal(inv.melt('plain'), false)
  assert.ok(inv.setCharm('charm_tusk'))
  assert.deepEqual(inv.meltBack('plain').pelt_wolf, [1, 2])
  assert.ok(inv.melt('plain'))
  assert.equal(inv.count('pelt_wolf'), 2)
  assert.equal(inv.count('charm_tusk'), 9999)
})

test('交戰時訂做不扣款或扣料，脫戰後訂做、穿戴和存檔一起完成', () => {
  const store = mem()
  let combat = true
  const inv = createInventory({ store, inCombat: () => combat })
  inv.gain(40, [['pelt_wolf', 4], ['pelt_deer', 2]])
  const before = structuredClone(inv.P)
  assert.equal(inv.makeCloak('cloak_wolf'), false)
  assert.deepEqual(inv.P, before)
  assert.match(inv.cloakCheck('cloak_wolf'), /脫離戰鬥/)
  combat = false
  assert.equal(inv.cloakCheck('cloak_wolf'), '')
  assert.equal(inv.makeCloak('cloak_wolf'), true)
  const next = createInventory({ store })
  assert.equal(next.P.gold, 0)
  assert.deepEqual(next.P.inv, { cloak_wolf: 1 })
  assert.equal(next.P.cloak, 'cloak_wolf')
  assert.equal(next.gear.dr, .04)
})
