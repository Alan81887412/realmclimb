// 單獨量全身律動。用同一組時間與攝影棚路徑，直接取世界座標再消去行進與轉向。
import { make, T } from './model.mjs'
import { takes } from './take.mjs'
const V = T.Vector3
const span = (xs) => Math.max(...xs) - Math.min(...xs)
const range = (a, k) => +(span(a.map((x) => x[k])) * 100).toFixed(2)
for (const s of ['boar', 'lynx']) {
  const { rig } = await make(s),
    { list, step } = takes(T, rig, s)
  const bone = (n) => rig.root.getObjectByName(n)
  for (const take of list.filter((k) => k.name === 'D' || k.M)) {
    const frames = []
    for (let i = 0; i < take.n; i++) {
      const { h, t, v } = step(take, i)
      const point = (b) =>
        b
          .getWorldPosition(new V())
          .sub(rig.root.position)
          .applyAxisAngle(new V(0, 1, 0), -h)
      const hips = point(bone('hips')),
        chest = point(bone('chest')),
        head = point(bone('head'))
      const feet = rig.feet.map((f) => point(f.toe))
      const back = point(bone('spine2'))
      const bend = back.y - hips.y - ((chest.y - hips.y) * (back.z - hips.z)) / (chest.z - hips.z)
      frames.push({
        t,
        v,
        hy: hips.y,
        cy: chest.y,
        hz: hips.z,
        head: head.x,
        reach: (feet[0].z + feet[1].z - feet[2].z - feet[3].z) / 2,
        bend,
        air: rig.minY() > 0.02,
        kick: (feet[2].z + feet[3].z) * 0.5,
        up: (feet[2].y + feet[3].y) * 0.5,
      })
    }
    if (take.M)
      console.log(
        s,
        take.name,
        '頭側移、後趾行程與抬高',
        range(frames, 'head'),
        range(frames, 'kick'),
        range(frames, 'up'),
      )
    else
      for (const [a, b] of [
        [264, 336],
        [366, 453],
      ]) {
        const f = frames.slice(a, b)
        let longest = 0,
          n = 0
        for (const x of f) {
          n = x.air ? n + 1 : 0
          longest = Math.max(longest, n)
        }
        console.log(
          s,
          f[0].v,
          ...['hy', 'cy', 'hz', 'reach', 'bend'].map((k) => range(f, k)),
          f.filter((x) => x.air).length + '/' + f.length,
          longest,
        )
      }
  }
}
