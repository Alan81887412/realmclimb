import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chatOutbox, receiveChat } from './chat.mjs'
import { createRoom } from './room.js'

test('合併連發、重複文字、補包亂序及舊版單句', () => {
  const out = chatOutbox(), r = { sayN: 0 }, lines = []
  const show = (_, t) => lines.push(t)
  const first = out.push('走'), second = out.push('走'), third = out.push('集合')
  for (const say of [third, first, second, third, { n: 4, t: '好' }]) receiveChat(r, 0, say, show)
  assert.deepEqual(lines, ['走', '走', '集合', '好'])
  assert.deepEqual(first.q, [])
  out.clear()
  assert.deepEqual(out.push('回來了'), { n: 4, t: '回來了', q: [] })
})

test('佇列有上限，超出時保留最新八句', () => {
  const out = chatOutbox(), lines = []
  let say
  for (let i = 0; i < 30; i++) say = out.push(String(i))
  assert.equal(say.q.length, 7)
  receiveChat({ sayN: 0 }, 0, say, (_, t) => lines.push(t))
  assert.deepEqual(lines, ['22','23','24','25','26','27','28','29'])
})

test('首見、斷線後舊快取及重連前的話不重播，後續全量快照仍可補漏', async t => {
  let wire
  const room = createRoom({ getUid: async () => 'self', transport: async () => ({
    start(cb) { wire = cb }, send: () => true,
  }) })
  t.after(() => room.destroy())
  await new Promise(resolve => setImmediate(resolve))
  const r = { sayN: 0 }, lines = [], out = chatOutbox()
  room.onPeers(peers => {
    for (const p of peers) if (!p.sameTab) receiveChat(r, p.sayBase, p.presence.say, (_, text) => lines.push(text))
  })
  let s = 0
  async function send(type, say) {
    wire.message(type, { p: 'other', s: ++s, d: { say } })
    await Promise.resolve()
  }
  wire.status(true)
  await send('f', out.push('舊'))
  out.push('一')
  await send('p', out.push('二'))
  wire.status(false)
  out.push('離線')
  wire.status(true)
  await send('p', out.push('早於快照'))
  await send('f', out.push('快照'))
  out.push('三')
  await send('f', out.push('四'))
  assert.deepEqual(lines, ['一', '二', '三', '四'])
})
