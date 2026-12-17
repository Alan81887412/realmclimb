// 野外鐵礦脈（mining.mjs）：照本體 GATHER.ore_iron 規則、長回時間、存檔與提示文字
import test from 'node:test'
import assert from 'node:assert/strict'
import { createMining, VEINS, CLUSTERS, MINE_T, REGROW, BIG_N, TOOL, promptText } from './mining.mjs'
import { createInventory, SHOPS } from './inventory.mjs'

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m } }

test('規則照本體：敲 2 秒、300 秒長回、要礦鎬，七處礦脈分屬兩個礦區', () => {
  assert.equal(MINE_T, 2)
  assert.equal(REGROW, 300)
  assert.equal(TOOL, 'pickaxe')
  assert.equal(VEINS.length, 7)
  for (const v of VEINS) assert.ok(CLUSTERS.some((c) => c.id === v.c))
  assert.equal(new Set(VEINS.map((v) => v.id)).size, VEINS.length)
})

test('敲一次得 1 塊，礦點進入長回；300 秒後才能再敲', () => {
  let t = 1_000_000
  const store = mem()
  const M = createMining({ store, now: () => t, rand: () => 0.5 })
  assert.equal(M.take('L1'), 1)
  assert.equal(M.ready('L1'), false)
  assert.equal(M.take('L1'), 0)
  assert.equal(Math.round(M.left('L1')), 300)
  assert.equal(M.readyIn('low'), 2)
  t += 299_000
  assert.equal(M.ready('L1'), false)
  t += 1_000
  assert.equal(M.ready('L1'), true)
  assert.equal(M.readyIn('low'), 3)
})

test('6% 敲到大塊得 3 塊；不存在的礦點不給', () => {
  const M = createMining({ store: mem(), rand: () => 0.01 })
  assert.equal(M.take('H2'), BIG_N)
  assert.equal(M.take('X9'), 0)
})

test('重新整理（重新讀存檔）不會讓礦脈提早長回；存檔時間被改到很久以後，最多等 300 秒', () => {
  let t = 5_000_000
  const store = mem()
  createMining({ store, now: () => t, rand: () => 0.5 }).take('H1')
  const again = createMining({ store, now: () => t })
  assert.equal(again.ready('H1'), false)
  store.setItem('rc_mine', JSON.stringify({ H1: t + 99_999_999 }))
  again.load()
  assert.ok(again.left('H1') <= REGROW)
  store.setItem('rc_mine', '壞掉的存檔')
  again.load()
  assert.equal(again.ready('H1'), true)
})

test('提示文字：沒礦鎬提示需要礦鎬、有礦鎬可敲、敲空顯示幾分幾秒', () => {
  assert.equal(promptText({ hasTool: false, left: 0 }), '鐵礦脈（需要礦鎬）')
  assert.equal(promptText({ hasTool: true, left: 0 }), '敲礦（鐵礦脈）')
  assert.equal(promptText({ hasTool: true, left: 125.2 }), '鐵礦脈（已敲空，2 分 6 秒後長回）')
  assert.equal(promptText({ hasTool: false, left: 9 }), '鐵礦脈（已敲空，9 秒後長回）')
})

test('布洛克賣礦鎬 80 金，買一次就夠（第二次不扣錢）', () => {
  assert.ok(SHOPS.brock.includes('pickaxe'))
  const inv = createInventory({ store: mem(), key: 'k' })
  inv.gain(200, [])
  assert.equal(inv.buy('pickaxe'), true)
  assert.equal(inv.P.gold, 120)
  assert.equal(inv.buy('pickaxe'), false)
  assert.equal(inv.P.gold, 120)
  assert.equal(inv.count('pickaxe'), 1)
})
