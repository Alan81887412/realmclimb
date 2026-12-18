// T198：選主只依遊戲心跳，不用等待真的三秒，也不依賴 WebSocket 排程。
import test from 'node:test'
import assert from 'node:assert/strict'
import { createMobSync } from './mobsync.mjs'

function setup(t) {
  const awards = [],
    callbacks = {}
  globalThis.window = {
    addEventListener(k, fn) {
      callbacks[k] = fn
    },
  }
  let now = 100,
    connected = true,
    onConnection
  t.mock.method(performance, 'now', () => now)
  const presence = {},
    peers = []
  const m = { sp: 'wolf', X: 0, Y: 0, head: 0, cb: { hp: 332, max: 332, st: 'roam', moves: {}, mcd: {} } }
  const room = {
    peerId: 'a',
    connected: () => connected,
    peers: () => peers,
    onConnection(cb) {
      onConnection = cb
    },
    presence(p) {
      Object.assign(presence, p)
    },
  }
  const sync = createMobSync(room, {
    MOBS: [m],
    CB: {},
    P: { X: 1, Y: 1 },
    freePack() {},
    adopt() {},
    reward(m) {
      awards.push([m.net.deathX, m.net.deathY])
    },
    hideTel() {},
    mobAnim() {},
  })
  function tick(ms = 110) {
    now += ms
    sync.tick(0.11)
  }
  tick()
  const peer = { peer: 'b', presence: { g: 'm1', mv: presence.mv, b72: [1, 1], s: [3, 4] } }
  peers.push(peer)
  tick(3100)
  assert.equal(sync.host, 'a')
  function link(value) {
    connected = value
    onConnection(value)
  }
  return { sync, presence, peer, m, peers, tick, link, awards, callbacks }
}

test('斷線即撤下舊快照，兩個 tick 之間重連也不能重送舊主控資格', (t) => {
  const { sync, presence, m, link, tick } = setup(t)
  m.net.hit(92, 1, 0, 0, 0, 0, false)
  m.cb.hp -= 92
  tick()
  assert.equal(presence.w72[0][5], 240)
  link(false)
  assert.equal(presence.b72, null)
  assert.equal(presence.w72, null)
  assert.deepEqual(presence.d72, [[100, 1, 92]])
  link(true)
  tick()
  assert.equal(sync.host, 'b')
  assert.equal(presence.b72[1], 0)
})

test('原主控重入三秒後仍沿用新帳本；接手者離線或停止送心跳能再接手', (t) => {
  for (const leave of [false, true]) {
    const { sync, presence, peer, peers, link, m, tick } = setup(t)
    const row = presence.w72[0]
    row[5] = 151
    row[24] = [['b', 181]]
    link(false)
    tick()
    link(true)
    peer.presence.w72 = [row]
    tick()
    peer.presence.b72 = [2, 1]
    tick(3100)
    assert.equal(sync.host, 'b')
    assert.equal(m.cb.hp, 151)
    assert.equal(presence.b72[1], 0)
    if (leave) peers.length = 0
    tick(leave ? 110 : 3600)
    assert.equal(sync.host, 'a')
    assert.equal(presence.b72[1], 1)
    assert.equal(m.cb.hp, 151)
  }
})

test('斷線命中已入帳 58，接手者只看到 37 時不可回血，補齊後可繼續同步', (t) => {
  const { sync, presence, peer, link, m, tick } = setup(t)
  const row = presence.w72[0]
  link(false)
  m.net.hit(58, 1, 0, 0, 0, 0, false)
  m.cb.hp = 155
  row[5] = 160
  row[24] = [
    ['a', 37],
    ['b', 45],
    ['c', 45],
    ['d', 45],
  ]
  peer.presence.w72 = [row]
  link(true)
  tick()
  assert.equal(sync.host, 'b')
  assert.equal(m.cb.hp, 155)
  assert.equal(m.net.book.get('a'), 58)
  assert.deepEqual(presence.d72, [[100, 1, 58]])
  row[5] = 139
  row[24][0][1] = 58
  peer.presence.w72 = [row]
  tick()
  assert.equal(m.cb.hp, 139)
  assert.equal(m.net.book.get('c'), 45)
  row[1]++
  row[5] = 332
  row[24] = []
  peer.presence.w72 = [row]
  tick()
  assert.equal(m.cb.hp, 332)
  assert.equal(m.net.mine, 0)
})

test('斷線補刀之後的舊活體快照不能復活，重播死亡快照也不再給獎', (t) => {
  const { presence, peer, m, link, tick, awards } = setup(t)
  const row = presence.w72[0]
  link(false)
  m.net.hit(58, 1, 0, 0, 0, 0, false)
  m.cb.st = 'dead'
  m.cb.hp = 0
  assert.equal(m.net.credit(), 0)
  assert.deepEqual(awards, [])
  row[5] = 21
  row[24] = [
    ['a', 37],
    ['b', 274],
  ]
  peer.presence.w72 = [row]
  link(true)
  tick()
  assert.equal(m.cb.st, 'dead')
  assert.equal(m.cb.hp, 0)
  row[5] = 0
  row[6] = 6
  row[19] = 423.62
  row[20] = 240.41
  row[24][0][1] = 58
  for (let i = 0; i < 3; i++) {
    peer.presence.w72 = [row]
    tick()
    assert.equal(m.net.credit(), 0)
    assert.equal(m.cb.st, 'dead')
    assert.deepEqual(awards, [[423.62, 240.41]])
  }
})

test('WebSocket 離房後舊訊息不會重建角色，自己重連也不重播其他人的舊姿勢', async (t) => {
  const { createRoom } = await import('./room.js')
  let api,
    now = 10
  const room = createRoom({
    peerId: 'a',
    getUid: async () => 'a',
    now: () => now,
    transport: async () => ({
      name: 'ws',
      graceMs: 0,
      start(h) {
        api = h
      },
      send() {
        return true
      },
      destroy() {},
    }),
  })
  t.after(() => room.destroy())
  await new Promise((resolve) => setImmediate(resolve))
  const members = [{ peer: 'b', uid: 'b' }]
  const remote = () => room.peers().find((p) => p.peer === 'b')?.presence
  const prior = { p: 'b', s: 1, d: { g: 'm1', n: '旅人', s: [578, 349], b72: [1, 1], w72: [[112]] } }
  api.status(true)
  api.members(members)
  api.message('f', prior)
  assert.equal(remote().s[0], 578)
  now++
  api.members([])
  api.message('f', prior)
  assert.equal(remote(), undefined)
  api.members(members)
  api.message('f', prior)
  api.status(false)
  api.status(true)
  api.members(members)
  assert.equal(remote().n, '旅人')
  assert.equal(remote().s, null)
  assert.equal(remote().b72, null)
  assert.equal(remote().w72, null)
  api.message('p', { p: 'b', s: 2, d: { s: [581, 349] } })
  assert.equal(remote().s[0], 581)
})

for (const reason of ['長斷', '換代', '離頁'])
  test('多人短斷期間擊殺遇到' + reason + '，仍按原死亡點補領一次', (t) => {
    const { m, link, tick, awards, callbacks } = setup(t)
    link(false)
    m.net.hit(332, 1, 0, 0, 0, 0, false)
    m.cb.st = 'dead'
    m.cb.hp = 0
    m.X = 423.91
    m.Y = 240.57
    assert.equal(m.net.credit(), 0)
    m.X += 3
    tick(3000)
    assert.deepEqual(awards, [])
    if (reason === '長斷') tick(500)
    if (reason === '換代') m.net.respawn()
    if (reason === '離頁') callbacks.pagehide()
    assert.deepEqual(awards, [[423.91, 240.57]])
    callbacks.pagehide()
    tick(4000)
    assert.equal(awards.length, 1)
  })

test('只有自己在房內時斷線不延後獎勵', (t) => {
  const { m, link, tick, peers } = setup(t)
  peers.length = 0
  tick()
  link(false)
  m.net.hit(332, 1, 0, 0, 0, 0, false)
  assert.equal(m.net.credit(), 1)
})
