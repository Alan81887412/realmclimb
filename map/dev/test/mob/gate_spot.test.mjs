import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

// 12-18 艾柏水門地點曲：30 m 內換曲、42 m 外換回；萊特岬照舊
test('地點曲：艾柏水門 30 m 進、42 m 出，萊特岬優先', () => {
  const src = readFileSync(new URL('../../combat/combat.js', import.meta.url), 'utf8')
  const a = src.indexOf('let laiteIn='), b = src.indexOf('function laiteSpot(){return')
  const P = { X: 0, Y: 0 }
  const spot = runInNewContext(src.slice(a, src.indexOf('\n', b)) + ';laiteSpot', { P, Math })
  const at = (x, y) => { P.X = x; P.Y = y; return spot() }
  assert.equal(at(650, 500), null)
  assert.equal(at(650, 563), 'gate')      // 牆南 29 m
  assert.equal(at(650, 555), 'gate')      // 37 m：已進入，緩衝內不切回
  assert.equal(at(650, 549), null)        // 43 m
  assert.equal(at(560, 592), null)        // 牆西端外 44 m
  assert.equal(at(590, 592), 'gate')      // 西端外 14 m
  assert.equal(at(585, 352), 'laite')     // 萊特岬
  assert.equal(at(560, 236), null)        // 城中心
})
