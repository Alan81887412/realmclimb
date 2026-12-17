import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { cues } from './cues.mjs'
import { createAudio } from './audio.mjs'
import { createInventory } from './inventory.mjs'

const root = new URL('../../../assets/audio/', import.meta.url)
const index = JSON.parse(readFileSync(new URL('audio-index.json', root)))

test('T147 每個事件有間隔，主音和疊音都有實檔與片段', () => {
  for (const [key, cue] of Object.entries(cues)) {
    assert.ok(cue.gap > 0, key)
    for (const part of [cue, ...(cue.layers || []), ...(cue.pick || [])]) {
      if (cue.pick && part === cue) continue
      const g = index.sounds[part.g]
      if (!part.file) assert.ok(g?.segs[part.n ?? 0]?.[1] > 0, key)
      const file = part.file || index.sprites[g.sp].file
      // '~/' 開頭是 map/ 底下的新音效（製作人 ElevenLabs 生成），其餘是 assets/audio 音效庫（要有出處）
      const at = file.startsWith('~/') ? new URL('../../' + file.slice(2), import.meta.url) : new URL(file, root)
      assert.ok(existsSync(at), file)
      if (!part.file) assert.ok(index.credits.some(c => c.files.includes(file)), file)
    }
  }
})

test('T147 音效開關、連發間隔、疊音排程與兩種藥水獨立', async t => {
  const starts = []
  const node = () => ({ connect(next) { return next } })
  const ctx = {
    currentTime: 7,
    createWaveShaper: node,
    createGain: () => ({ ...node(), gain: {} }),
    createBufferSource: () => ({
      ...node(), playbackRate: {},
      start(...args) { starts.push(args) },
    }),
    decodeAudioData: () => ({}),
  }
  let now = 0, enabled = true
  t.mock.method(performance, 'now', () => now)
  t.mock.method(globalThis, 'setInterval', () => 0)
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: () => index, arrayBuffer: () => null }))
  const audio = createAudio({ ctx: () => ctx, sfxOn: () => enabled })
  assert.ok(await audio.init())
  // 用獨立樣本測排程，日後把任一正式事件改為單檔也不用改測試。
  cues.testTone = { g: 'ui-confirm', gap: .35, layers: [{ g: 'ui-confirm', delay: .14 }] }
  t.after(() => { delete cues.testTone })
  audio.play('testTone')
  audio.play('testTone')
  await new Promise(setImmediate)
  assert.deepEqual(starts.map(s => s[0]), [7, 7.14])
  now = 500
  audio.play('testTone')
  audio.play('potion')
  audio.play('qpot')
  await new Promise(setImmediate)
  const n = 6 + (cues.potion.layers?.length || 0) + (cues.qpot.layers?.length || 0)
  assert.equal(starts.length, n)
  assert.notDeepEqual([cues.potion.g, cues.potion.file, cues.potion.n], [cues.qpot.g, cues.qpot.file, cues.qpot.n])
  audio.play('heroDown')
  enabled = false
  assert.equal(audio.play('forge'), false)
  await new Promise(setImmediate)
  assert.equal(starts.length, n)
})

test('T147 完成消耗、整備和拾回才響，中斷及失敗不報成功', () => {
  const events = []
  let finish
  const inv = createInventory({
    store: null, sfx: k => events.push(k),
    heal: (f, d, b, u, done) => { finish = done; return true },
  })
  assert.equal(inv.useScroll(), false)
  inv.gain(1000, [['pelt_wolf', 3], ['tusk', 3], ['tpscroll', 1], ['qpot', 1], ['potion', 1]])
  inv.use('potion', .5)
  assert.deepEqual(events, [])
  finish()
  inv.use('qpot', .5)
  finish()
  inv.useScroll()
  inv.upgrade()
  inv.upgrade()
  inv.died(10, 20)
  inv.bagCheck(14, 20)
  inv.bagCheck(10, 20)
  inv.bagCheck(10, 20)
  // 試玩版開到二階後，第二次整備缺鐵礦而失敗，只響拒絕音、不響打鐵
  assert.deepEqual(events, ['potion', 'qpot', 'scroll', 'forge', 'deny', 'bagReturn'])
})

test('12-17 pick 依權重挑版本、stop 收掉播放中的聲音', async t => {
  const starts = [], stops = []
  const node = () => ({ connect(next) { return next } })
  const ctx = {
    currentTime: 3,
    createWaveShaper: node,
    createGain: () => ({ ...node(), gain: { value: 1, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {} } }),
    createBufferSource: () => ({ ...node(), playbackRate: {}, start(...a) { starts.push(a) }, stop(t) { stops.push(t) } }),
    decodeAudioData: (b) => ({ duration: 0.5, b }),
  }
  const got = []
  let r = .699999, ms = 0
  t.mock.method(performance, 'now', () => ms)
  t.mock.method(globalThis, 'setInterval', () => 0)
  t.mock.method(globalThis, 'fetch', async (u) => { got.push(String(u)); return { ok: true, json: () => index, arrayBuffer: () => String(u) } })
  const audio = createAudio({ ctx: () => ctx, sfxOn: () => true })
  await audio.init()
  t.mock.method(Math, 'random', () => r)
  audio.play('dashHit')
  await new Promise(setImmediate)
  assert.ok(got.some(u => u.endsWith('/map/sfx/dash_hit_a.mp3')))
  r = .7
  ms = 200
  audio.play('dashHit')
  await new Promise(setImmediate)
  assert.ok(got.some(u => u.endsWith('/map/sfx/dash_hit_b.mp3')), '權重 7:3，抽到 0.7 應選第二版')
  assert.equal(starts.length, 2)
  audio.play('tpGo')
  await new Promise(setImmediate)
  audio.stop('tpGo')
  assert.equal(stops.length, 1)
})

test('首次傳送尚未解碼時取消，施放與出發都不補播，同一時刻重試只播新的一次', async t => {
  const starts = [], pending = []
  const node = () => ({ connect(next) { return next } })
  const ctx = {
    currentTime: 2,
    createWaveShaper: node,
    createGain: () => ({ ...node(), gain: {} }),
    createBufferSource: () => ({ ...node(), playbackRate: {}, start() { starts.push(this.buffer.file) } }),
    decodeAudioData: file => file.includes('/map/sfx/')
      ? new Promise(resolve => pending.push(() => resolve({ duration: 1, file })))
      : { duration: 1, file },
  }
  t.mock.method(performance, 'now', () => 0)
  t.mock.method(globalThis, 'setInterval', () => 0)
  t.mock.method(globalThis, 'fetch', async u => ({ ok: true, json: () => index, arrayBuffer: () => String(u) }))
  const audio = createAudio({ ctx: () => ctx, sfxOn: () => true })
  await audio.init()
  audio.play('tpCast')
  audio.play('tpGo')
  await new Promise(setImmediate)
  assert.equal(pending.length, 2)
  audio.stop('tpCast')
  audio.stop('tpGo')
  audio.play('tpCast')
  pending.forEach(done => done())
  await new Promise(setImmediate)
  assert.deepEqual(starts.map(file => file.split('/').pop()), ['tp_cast.mp3'])
})
