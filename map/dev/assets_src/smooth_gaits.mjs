// 在儲存庫根目錄用 Node 與 three@0.128.0 執行。只更新下列步態，保留攻擊與 UUID。
// T11 輸出已做過前腳反解，不能直接從原始 Meshy 重新濾波。
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
const { Quaternion: Q } = createRequire(import.meta.url)('three')
const read = (path) => JSON.parse(readFileSync(path))
const load = (v, i) => new Q().fromArray(v, 4 * i).normalize()
function save(t, i, q) {
  if (q.dot(load(t.values, i)) < 0) q.set(-q.x, -q.y, -q.z, -q.w)
  q.toArray(t.values, 4 * i)
}
function peak(t) {
  let m = 0
  for (let i = 1; i < t.times.length; i++)
    m = Math.max(m, load(t.values, i).angleTo(load(t.values, i - 1)) / (t.times[i] - t.times[i - 1]))
  return m
}
for (const sp of ['boar', 'lynx']) {
  const file = 'map/c/' + sp + '_meshy.json'
  const out = read(file)
  const { clips } = read('map/c/' + sp + '_support.json')
  const source =
    sp === 'boar'
      ? JSON.parse(
          execFileSync('git', ['show', 'ab73c3d1124be8acbe2c6854d7b12c353dcc7ee3:' + file], {
            maxBuffer: 8000000,
          }),
        )
      : read('map/dev/assets_src/lynx_meshy/lynx_meshy.json')
  for (const [name, info] of Object.entries(clips)) {
    if (sp === 'boar' && name !== 'B_wolf_run_fight_forward') continue
    const c = source[name]
    assert.equal(out[name].uuid, c.uuid)
    for (const t of c.tracks) {
      const n = t.times.length - 1
      if (n < 2 || t.type !== 'quaternion') continue
      const original = t.values.slice()
      if (sp === 'lynx') {
        // 尾鏈首尾各分攤一半的接縫，前後兩格逐漸減弱。
        if (!t.name.startsWith('tail')) continue
        const mid = load(original, 0).slerp(load(original, n), 0.5)
        for (let i = 0; i <= 2; i++)
          for (const j of [i, n - i]) {
            const correction = mid.clone().multiply(load(original, j === i ? 0 : n).invert())
            save(t, j, new Q().slerp(correction, [1, 0.66, 0.33][i]).multiply(load(original, j)))
          }
        assert(load(t.values, 0).angleTo(load(t.values, n)) < 1e-6)
      } else {
        const match = /^(clavicle|front|rear).*([LR])\.quaternion$/.exec(t.name)
        if (!match || peak(t) < 25) continue
        const foot = info.feet[(match[1] === 'rear' ? 'rear' : 'front') + 'Toe' + match[2]]
        // 保留整個承重窗與包住邊界的鍵，只在擺腿段做球面低通。
        for (let pass = 0; pass < 3; pass++) {
          const prev = t.values.slice()
          for (let i = 0; i < n; i++) {
            const phase = (i / n - foot.start + 1) % 1
            if (phase <= foot.duty + 1 / n || phase >= 1 - 1 / n) continue
            const avg = load(prev, (i + n - 1) % n).slerp(load(prev, (i + 1) % n), 0.5)
            const q = load(prev, i).slerp(avg, 0.48)
            save(t, i, q)
            if (i === 0) save(t, n, q)
          }
        }
      }
      console.log(name, t.name, peak({ ...t, values: original }).toFixed(2), peak(t).toFixed(2))
      const target = out[name].tracks.find((a) => a.name === t.name)
      assert.deepEqual(target.times, t.times)
      target.values = t.values
    }
  }
  writeFileSync(file, JSON.stringify(out) + '\n')
}
