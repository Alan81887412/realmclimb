import test from 'node:test'
import assert from 'node:assert/strict'
import { actions, createInput, keyName } from './input.mjs'
const input = () => createInput(null)
test('預設每個實體鍵只對應一個動作，含八格、滑鼠與方向鍵', () => {
  const p = input()
  for (const [id, , a, b] of actions) {
    assert.equal(p.action(a), id)
    if (b) assert.equal(p.action(b), id)
  }
  for (let i = 1; i <= 8; i++) assert.equal(p.action('Digit' + i), 'skill' + i)
  assert.equal(p.action('Mouse0'), 'attack')
  assert.equal(p.action('Mouse2'), 'guard')
  assert.equal(p.action('Space'), 'dodge')
  assert.equal(p.action('AltLeft'), 'jump')
  assert.equal(p.label('jump'), 'Alt')
  assert.equal(keyName('Mouse1'), '中鍵')
})
test('按住主副鍵時只觸發一次，兩鍵全放才結束', () => {
  const p = input(),
    log = []
  const off = p.onPress('forward', (id) => log.push(id))
  p.onRelease('forward', (id, cancel) => log.push(cancel ? '取消' : '放開'))
  p.press('KeyW')
  p.press('KeyW')
  p.press('ArrowUp')
  assert.ok(p.justPressed('forward'))
  p.endFrame()
  assert.ok(!p.justPressed('forward'))
  p.release('KeyW')
  assert.ok(p.isDown('forward'))
  p.release('ArrowUp')
  p.release('ArrowUp')
  off()
  p.press('KeyW')
  p.reset()
  assert.deepEqual(log, ['forward', '放開', '取消'])
  assert.ok(!p.isDown('forward') && !p.justPressed('forward'))
})
test('短按保留至幀末，改鍵取消未放開的按鍵', () => {
  const p = input()
  p.press('KeyJ')
  p.release('KeyJ')
  assert.ok(p.justPressed('journal') && !p.isDown('journal'))
  p.press('Mouse2')
  let cancel = false
  p.onRelease('guard', (_, v) => (cancel = v))
  p.bind('guard', 0, 'KeyG')
  assert.ok(cancel && !p.isDown('guard'))
  assert.equal(p.action('Mouse2'), undefined)
})
test('交換須明確確認，主副鍵都能交換、清除、讀回與還原', () => {
  const store = {
    getItem() {
      return this.data
    },
    setItem(k, v) {
      this.data = v
    },
  }
  const p = createInput(store)
  assert.deepEqual(p.bind('skill8', 1, 'KeyM'), { conflict: { id: 'map', slot: 0 } })
  assert.equal(p.action('KeyM'), 'map')
  p.bind('skill8', 1, 'KeyM', true)
  assert.equal(p.label('map'), '—')
  p.bind('skill8', 0, 'KeyE', true)
  assert.equal(p.label('interact'), '8')
  p.bind('skill8', 0, null)
  const q = createInput(store)
  assert.equal(q.label('skill8'), 'M')
  q.restore()
  assert.equal(createInput(store).label('skill8'), '8')
})
test('不可信或無法寫入的儲存空間仍可操作', () => {
  const p = createInput({
    getItem() {
      return '{"forward":["KeyQ","KeyQ"]}'
    },
    setItem() {
      throw Error()
    },
  })
  assert.equal(p.label('forward'), 'W')
  assert.equal(p.bind('guard', 1, 'KeyV').saved, false)
  assert.equal(p.action('KeyV'), 'guard')
  for (const invalid of ['Mouse4', '<b>', 'Unidentified', ''])
    assert.throws(() => p.bind('jump', 0, invalid))
})
