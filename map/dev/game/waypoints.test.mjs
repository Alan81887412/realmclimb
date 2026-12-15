// 傳送點解鎖與存檔、傳送卷軸買賣與扣除
import test from 'node:test'
import assert from 'node:assert/strict'
import { createWaypoints, WAYPOINTS } from './waypoints.mjs'
import { createInventory, sellable, SHOPS } from './inventory.mjs'

const mem = () => ({ d: {}, getItem(k) { return this.d[k] ?? null }, setItem(k, v) { this.d[k] = v } })

test('走進半徑才解鎖、存檔帶走、換角色清空', () => {
  const store = mem()
  let cid = 'a'
  const got = []
  const W = createWaypoints({ store, cid: () => cid, onUnlock: (w) => got.push(w.id) })
  assert.equal(W.count(), 0)
  W.enter(560, 150 + 30) // 南橋外 30 m
  assert.equal(W.count(), 0)
  W.enter(470, 243)
  W.enter(470, 243) // 重複不再通知
  assert.deepEqual(got, ['wgate'])
  assert.ok(W.has('wgate'))
  const W2 = createWaypoints({ store, cid: () => cid })
  assert.ok(W2.has('wgate'))
  cid = 'b' // 重新創角
  assert.equal(W2.count(), 0)
  assert.equal(W2.list().filter((w) => w.on).length, 0)
})

test('傳送點 6–10 個、id 不重複', () => {
  assert.ok(WAYPOINTS.length >= 6 && WAYPOINTS.length <= 10)
  assert.equal(new Set(WAYPOINTS.map((w) => w.id)).size, WAYPOINTS.length)
})

test('瑟琳賣傳送卷軸 30 金、可堆疊、商會不收、施放完成才扣', () => {
  const inv = createInventory({ store: mem(), key: 'k' })
  assert.ok(SHOPS.selene.includes('tpscroll'))
  inv.P.gold = 100
  assert.ok(inv.buy('tpscroll'))
  assert.ok(inv.buy('tpscroll'))
  assert.equal(inv.P.gold, 40)
  assert.equal(inv.count('tpscroll'), 2)
  assert.ok(!sellable(inv.P).includes('tpscroll'))
  assert.equal(inv.use('tpscroll'), false)
  assert.equal(inv.count('tpscroll'), 2)
  assert.ok(inv.useScroll())
  assert.equal(inv.count('tpscroll'), 1)
})
