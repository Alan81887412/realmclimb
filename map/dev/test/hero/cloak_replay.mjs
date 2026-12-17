// 直接跑遊戲使用的 WebAssembly 與 JS 蒙皮，供 cloak_distance.py 核對。
import { readFileSync, writeFileSync } from 'node:fs'
import { garment } from '../../game/cloak_fit.mjs'
const { instance } = await WebAssembly.instantiate(
  readFileSync(new URL('../../game/cloak_fit.wasm', import.meta.url)),
)
const dir = process.argv[2],
  d = JSON.parse(readFileSync(dir + '/motion.json'))
function geo(g) {
  const position = {
    array: new Float32Array(g.p),
    count: g.p.length / 3,
    getX: (i) => g.p[3 * i],
    getY: (i) => g.p[3 * i + 1],
    getZ: (i) => g.p[3 * i + 2],
  }
  return {
    attributes: { position, skinIndex: { array: g.j }, skinWeight: { array: g.w } },
    index: { array: g.f, count: g.f.length },
  }
}
const run = garment(
  instance.exports,
  geo(d.body),
  geo(d.cloth),
  dir.split('/').at(-1)[0],
  d.names.indexOf('mixamorigSpine1'),
)
const times = [],
  out = [],
  dest = new Float32Array(d.cloth.p.length)
for (const poses of Object.values(d.frames))
  for (const pose of poses) {
    const m = new Float32Array(pose.flat()),
      t = performance.now()
    if (!run(m, dest)) throw Error('披肩求解失敗')
    times.push(performance.now() - t)
    out.push(Buffer.from(new Uint8Array(dest.buffer)))
  }
writeFileSync(dir + '/final.bin', Buffer.concat(out))
writeFileSync(dir + '/timings.json', JSON.stringify(times))
