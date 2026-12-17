// 12-17 C3-B：同隊隊友擊倒、自己沒出傷但在 40 m 內只分經驗（credit 回傳 2）；自己有出傷照舊（1）；不同隊或太遠不給（0）
import test from 'node:test'
import assert from 'node:assert/strict'
import { createMobSync, SHARE_R } from './mobsync.mjs'

function setup({ party = null, px = 0, py = 0 } = {}) {
  globalThis.window = { RC_PARTY: { state: () => party } }
  const wolf = { sp: 'wolf', X: 0, Y: 0, head: 0, cb: { max: 100, hp: 100, st: 'roam', moves: {}, mcd: {} } }
  const world = { MOBS: [wolf], P: { X: px, Y: py }, CB: {} }
  const room = { peerId: 'me', connected: () => true }
  const sync = createMobSync(room, world)
  try { sync.tick(1) } catch (e) {}  // 只需要 register 建好 m.net，後面的房間同步在這裡不測
  return { wolf, sync }
}

test('自己有出傷：經驗與掉落（1），只結算一次', () => {
  const { wolf } = setup()
  wolf.net.mine = 30
  wolf.net.book.set('me', 30)
  assert.equal(wolf.net.credit(), 1)
  assert.equal(wolf.net.credit(), 0)
})

test('同隊隊友出傷、自己在範圍內沒出傷：只分經驗（2）', () => {
  const party = { id: 'p1', members: [{ peer: 'me' }, { peer: 'mate' }] }
  const { wolf } = setup({ party, px: SHARE_R - 1 })
  wolf.net.book.set('mate', 100)
  assert.equal(wolf.net.credit(), 2)
  assert.equal(wolf.net.credit(), 0)
})

test('太遠、不同隊、沒組隊：都不給', () => {
  const party = { id: 'p1', members: [{ peer: 'me' }, { peer: 'mate' }] }
  let r = setup({ party, px: SHARE_R + 1 })
  r.wolf.net.book.set('mate', 100)
  assert.equal(r.wolf.net.credit(), 0)
  r = setup({ party })
  r.wolf.net.book.set('stranger', 100)
  assert.equal(r.wolf.net.credit(), 0)
  r = setup({ party: null })
  r.wolf.net.book.set('mate', 100)
  assert.equal(r.wolf.net.credit(), 0)
})
