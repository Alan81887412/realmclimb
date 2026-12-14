import { walk, fight, run } from './rig.mjs'
const quant = (xs, p) => {
  const a = xs.slice().sort((a, b) => a - b),
    q = (a.length - 1) * p,
    i = Math.floor(q)
  return a[i] + (a[Math.ceil(q)] - a[i]) * (q - i)
}
const median = (xs) => quant(xs, 0.5)
const round = (x) => +x.toFixed(6)
const V = THREE.Vector3
// 用同一批掌墊頂點的重心計算水平速度，不用每格變動的最低頂點。
export function probe(rig, f) {
  const p = new V(),
    v = new V()
  let y = Infinity
  for (const s of f.probes) {
    rig.vertex(s, v)
    p.add(v)
    y = Math.min(y, v.y)
  }
  p.divideScalar(f.probes.length)
  const axis = new V(0, 0, 1).applyQuaternion(f.toe.getWorldQuaternion(new THREE.Quaternion()))
  return { x: p.x, y, z: p.z, pitch: (Math.asin(axis.y) * 180) / Math.PI }
}
function support(rows, period, pool) {
  const N = rows.length,
    dt = period / N,
    low = Math.min(...rows.map((p) => p.y))
  const get = (i) => rows[(i + N) % N]
  // 約 1/30 秒的對稱差分。各腳分別找低且向後掃的最長連續區間，跨首尾合併。
  const h = Math.max(1, Math.round(1 / (60 * dt)))
  const speeds = rows.map((p, i) => (get(i - h).z - get(i + h).z) / (2 * h * dt))
  const mask = rows.map((p, i) => p.y <= low + 0.08 && speeds[i] > 0)
  let start = 0,
    count = 0
  for (let i = 0; i < N; i++) {
    if (!mask[i] || mask[(i + N - 1) % N]) continue
    let n = 1
    while (n < N && mask[(i + n) % N]) n++
    if (n > count) {
      start = i
      count = n
    }
  }
  if (count < 0.04 * N) throw Error('找不到支撐期')
  const indices = Array.from({ length: count }, (_, k) => (start + k) % N)
  const v = indices.map((i) => speeds[i])
  pool.push(...v)
  return {
    start: round(start / N),
    duty: round(count / N),
    count,
    low: round(low),
    speed: round(median(v)),
    p05: round(quant(v, 0.05)),
    p95: round(quant(v, 0.95)),
    maxPitch: round(Math.max(...indices.map((i) => rows[i].pitch))),
  }
}
export function measure(rig, N = 480) {
  const clips = {}
  for (const name of [walk, fight, 'wolf_trot', run]) {
    const duration = rig.duration(name)
    const frames = Array.from({ length: N }, (_, i) => {
      rig.sample(name, (duration * i) / N)
      return rig.feet.map((f) => probe(rig, f))
    })
    const feet = {},
      pool = []
    rig.feet.forEach(
      (f, k) =>
        (feet[f.name] = support(
          frames.map((row) => row[k]),
          duration,
          pool,
        )),
    )
    const all = Object.values(feet)
    const speed = round(median(pool))
    const floor = round(-Math.min(...all.map((a) => a.low)))
    // 原片段依校正速度前進，保留每次完整支撐的首尾與最大偏移。
    all.forEach((f, k) => {
      const start = Math.round(f.start * N),
        first = frames[start][k]
      let max = 0,
        end = 0
      for (let i = 0; i < f.count; i++) {
        const p = frames[(start + i) % N][k]
        end = Math.hypot(p.x - first.x, p.z - first.z + (speed * duration * i) / N)
        max = Math.max(max, end)
      }
      Object.assign(f, { drift: round(max), end: round(end) })
    })
    clips[name] = { duration, speed, floor, feet }
  }
  return { scale: rig.root.scale.x, samples: N, clips }
}
