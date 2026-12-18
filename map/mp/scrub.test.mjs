import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

// 12-18：其他玩家逐格對時的攻擊片段，在相鄰兩筆之間內插片段時間，不再每秒 10 格跳動
test('遠端攻擊片段（ts=0）依畫面時間內插，下一筆未到時依速度補最多 0.15 秒', () => {
  const src = readFileSync(new URL('./mp.js', import.meta.url), 'utf8')
  const a = src.indexOf('function animTick('), b = src.indexOf('function push(')
  const played = []
  const ctx = { AQ: 8, INTERP_MS: 150, Math, playAnim: (r, restart) => { played.push(restart); r.cur.time = r.anim.t } }
  const { animTick } = runInNewContext(src.slice(a, b) + ';({animTick})', ctx)
  const act = { time: 0, getClip: () => ({ duration: 0.8 }) }
  const r = { cur: act, anim: { n: 'A', t: 0, ts: 0, rs: 3, at: 1000, once: 1 },
    aq: { blade: new Int16Array(8), n: new Array(8).fill(''), t: new Float64Array(8), ts: new Float64Array(8), once: new Uint8Array(8), rs: new Int32Array(8), at: new Float64Array(8), h: 0, cnt: 0 } }
  const add = (t, at) => { const q = r.aq, i = (q.h + q.cnt) % 8; q.n[i] = 'A'; q.t[i] = t; q.ts[i] = 0; q.rs[i] = 3; q.at[i] = at; q.once[i] = 1; q.cnt++ }
  add(0.1, 1100); add(0.2, 1200)
  animTick(r, 1150 + 150)          // 畫面時間 1150：介於 1100（0.1）與 1200（0.2）之間
  assert.ok(Math.abs(act.time - 0.15) < 1e-9, String(act.time))
  animTick(r, 1250 + 150)          // 1250：最後一筆已套用（0.2），之後沒有新筆 → 依速度 1 秒／秒補 0.05
  assert.ok(Math.abs(act.time - 0.25) < 1e-9, String(act.time))
  animTick(r, 1600 + 150)          // 補最多 0.15 秒
  assert.ok(Math.abs(act.time - 0.35) < 1e-9, String(act.time))
})
