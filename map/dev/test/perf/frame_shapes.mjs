// 從根目錄執行 node map/dev/test/perf/frame_shapes.mjs 基準版號
// 用兩套實際披肩姿勢資料還原特徵，單獨量最近鄰搜尋與插值，排除碰撞求解器。
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import assert from 'node:assert/strict'
import { decode, shapes } from '../../game/cloak_shapes.mjs'

const rev = process.argv[2] || '3c0905d'
const src = execFileSync('git', ['show', rev + ':map/dev/game/cloak_shapes.mjs'])
const original = await import('data:text/javascript;base64,' + Buffer.concat([src, Buffer.from('\nexport {axes}')]).toString('base64'))
const names = ['Spine1', ...original.axes].map(n => 'mixamorig' + n)
const jobs = []
for (const sex of ['m', 'f']) {
  const data = gunzipSync(readFileSync(new URL('../../../m/wolf_' + sex + '.dat', import.meta.url)))
  const table = decode(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength))
  const matrices = []
  const before = original.shapes(table, names), after = shapes(table, names)
  const a = new Float32Array(3 * table.v), b = a.slice()
  for (let i = 0; i < table.count; i++) {
    const m = new Float32Array(16 * names.length)
    m[0] = m[5] = m[10] = m[15] = 1
    let k = i * 12 * original.axes.length
    for (let j = 16; j < m.length; j += 16) {
      m[j + 15] = 1
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) m[j + 4*c + r] = table.centers[k++] / .145
        m[j + 12 + r] = table.centers[k++] - m[j + 4 + r]
      }
    }
    for (const offset of [0, .015]) {
      m[28] += offset
      before(m, a)
      after(m, b)
      assert.deepStrictEqual(a, b, sex + i)
      matrices.push(m.slice())
    }
  }
  jobs.push({ before, after, matrices, a })
}
function measure(key) {
  const start = process.threadCpuUsage()
  for (const job of jobs) for (const m of job.matrices) job[key](m, job.a)
  const delta = process.threadCpuUsage(start)
  return (delta.user + delta.system) / jobs.reduce((n, j) => n + j.matrices.length, 0)
}
const times = { before: [], after: [] }
for (let i = 0; i < 8; i++)
  for (const key of i % 2 ? ['before', 'after'] : ['after', 'before']) times[key].push(measure(key))
console.log('逐分量相同', jobs.map(j => j.matrices.length), '每姿勢 µs', times)
