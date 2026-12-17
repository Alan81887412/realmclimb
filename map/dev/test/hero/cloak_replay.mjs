import { garment } from '../../game/cloak_fit.mjs'
// 與遊戲共用骨架特徵、插值和壓縮表。輸出蒙皮後要加的修正量與蒙皮前身體內收量。
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { decode, shapes } from '../../game/cloak_shapes.mjs'
const dir = process.argv[2]
const d = JSON.parse(readFileSync(dir + '/motion.json'))
const sex = d.body.p.length === 19500 * 3 ? 'm' : 'f'
const buf = gunzipSync(readFileSync(new URL('../../../m/wolf_' + sex + '.dat', import.meta.url)))
const table = decode(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength))
if (d.body.p.length !== table.n * 3 || d.cloth.p.length !== table.v * 3) throw Error('網格版本不符')
const { instance } = await WebAssembly.instantiate(
  readFileSync(new URL('../../game/cloak_fit.wasm', import.meta.url)),
)
function geo(g) {
  return {
    attributes: {
      position: { array: new Float32Array(g.p) },
      skinIndex: { array: g.j },
      skinWeight: { array: g.w },
    },
    index: { array: g.f, count: g.f.length },
  }
}
const relax = garment(instance.exports, geo(d.body), geo(d.cloth), sex, table)
const run = shapes(table, d.names, relax),
  out = [],
  times = [],
  dest = new Float32Array(table.v * 3)

function replay(m) {
  const t = performance.now()
  if (!run(m, dest)) throw Error('姿勢修正失敗')
  times.push(performance.now() - t)
  out.push(Buffer.from(new Uint8Array(dest.buffer)))
}
if (process.argv[3] === '--flow') {
  // 同一條錄影逐幀重播修正。完全相同的姿勢沿用上幀，與角色端相同。
  const a = readFileSync(dir + '/live.bin'),
    width = d.names.length * 16,
    stride = width + dest.length
  const data = new Float32Array(a.buffer, a.byteOffset, a.byteLength / 4)
  if (!data.length || data.length % stride) throw Error('錄影長度不符')
  const last = new Float32Array(width)
  for (let off = 0; off < data.length; off += stride) {
    const m = data.subarray(off, off + width)
    if (off && !m.some((v, i) => Math.abs(v - last[i]) > 1e-6)) {
      out.push(out.at(-1))
      times.push(0)
    } else {
      replay(m)
      last.set(m)
    }
  }
} else {
  for (const poses of Object.values(d.frames)) for (const pose of poses) replay(new Float32Array(pose.flat()))
}
writeFileSync(dir + '/final.bin', Buffer.concat(out))
writeFileSync(
  dir + '/inset.bin',
  new Uint8Array(table.inset.buffer, table.inset.byteOffset, table.inset.byteLength),
)
writeFileSync(dir + '/timings.json', JSON.stringify(times))
