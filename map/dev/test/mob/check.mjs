import { terrainTurns, turns } from './turn.mjs'
import { terrainCases } from './terrain.mjs'
import { headCheck } from './head.mjs'
import { make, T, fs } from './model.mjs'
import { takes, misses } from './take.mjs'
const V = T.Vector3
for (const s of ['boar', 'lynx']) {
  if (process.env.SPECIES && !['boar', 'lynx'].includes(process.env.SPECIES)) throw Error('未知物種')
  if (process.env.SPECIES && process.env.SPECIES !== s) continue
  const { rig: player } = await make(s),
    bones = player.skin.skeleton.bones
  const { list, step } = takes(T, player, s)
  // 逐頂點重建正規化權重，包含腕緣、獠牙等掌墊以外的部位。
  const { position, skinIndex, skinWeight } = player.skin.geometry.attributes
  const vertices = Array.from({ length: position.count }, (_, i) => {
    const p = new V().fromBufferAttribute(position, i).applyMatrix4(player.skin.bindMatrix)
    const weights = []
    let sum = 0
    for (let j = 4 * i; j < 4 * i + 4; j++) {
      const k = skinIndex.array[j],
        w = skinWeight.array[j]
      if (!w) continue
      weights.push({ bone: bones[k], w, p: p.clone().applyMatrix4(player.skin.skeleton.boneInverses[k]) })
      sum += w
    }
    for (const a of weights) a.w /= sum
    return { weights }
  })
  for (const a of vertices) a.p = player.vertex(a, new V())
  const region = headCheck(T, player.skin, vertices, s === 'boar')
  const hits = region.init(),
    inside = region.inside()
  console.log(s, region.head, region.body, hits(), region.detail, inside())
  if (inside() || hits()) throw Error('靜姿頭部相交')
  const v = new V(),
    pos = (b) => b.getWorldPosition(new V())
  const basis = player.feet.map((f) => f.probes.reduce((z, p) => z + p.bind.z, 0) / f.probes.length)
  function footRow(f) {
    return { name: f.name, count: 0, speeds: [], gap: 0, drift: 0, residual: 0, pitch: -90, toe: -90 }
  }
  function metrics() {
    return {
      frames: 0,
      low: Infinity,
      cross: 0,
      reverse: 0,
      crossed: 0,
      minSide: Infinity,
      air: 0,
      steps: [0, 0, 0, 0],
      min: 180,
      max: 0,
      jump: 0,
      rear: 0,
      feet: player.feet.map(footRow),
    }
  }
  const results = {}
  const cases = process.env.MISS
    ? misses(list)
    : process.env.TURN_TERRAIN
      ? terrainTurns(list)
      : process.env.TURN
        ? turns(list)
        : process.env.TERRAIN
          ? terrainCases()
          : list
  for (const take of cases) {
    const ground = take.ha || (() => 0)
    const row = (results[take.name] = metrics())
    if (take.name === 'D') for (const name of ['FG', 'H']) results[name] = metrics()
    let prev = null
    const anchor = Array(4),
      previous = Array(4)
    for (let i = 0; i < take.n; i++) {
      const { states, h, total } = step(take, i)
      if (take.name === '階R' && [0, 112, 269].includes(i)) {
        const layers = states.map((st) => (st.locked ? Number(st.anchor.y > 0.125) : -1))
        if (layers.includes(-1) || layers.reduce((a, b) => a + b, 0) !== 2)
          throw Error(s + ' 第 ' + i + ' 格未穩定分踩上下階 ' + layers)
      }
      if (take.path && i >= take.landing) {
        if (states.every((st) => !st.locked && !st.sliding)) row.air++
        if (i === take.n - 1 && !states.every((st) => st.locked)) throw Error(take.name + ' 收招未鎖定')
      }
      const rows = [row]
      if (take.name === 'D' && i >= 252 && i < 453) {
        rows.push(results.H)
        if (i < 391) rows.push(results.FG)
      }
      if (take.heading && !take.M && states.every((st) => !st.locked)) row.air++
      const forward = new V(Math.sin(h), 0, Math.cos(h))
      let low = Infinity
      for (const vert of vertices) {
        const p = player.vertex(vert, vert.p)
        const gap = p.y - ground(p.x, p.z)
        if (gap < low) {
          low = gap
          if (low < row.low) row.at = [i, vert.weights[0].bone.name, p.x, p.z]
        }
      }
      const cross = hits() + inside()
      for (const data of rows) {
        data.frames++
        data.low = Math.min(data.low, low)
        data.cross += cross
        data.travel = total
        if (prev)
          bones.forEach((b, k) => {
            const angle = (b.quaternion.angleTo(prev[k]) * 180) / Math.PI
            if (take.name.startsWith('階') && b.name.startsWith('rear') && angle > data.rear) {
              data.rear = angle
              data.rearPeak = [i, b.name]
            }
            if (take.name.startsWith('階') && b.name === 'rearLwrR' && i >= 7 && i <= 13)
              (data.trace ??= []).push(angle)
            if (angle > data.jump) {
              data.jump = angle
              data.peak = [i, b.name]
            }
          })
      }
      prev = bones.map((b) => b.quaternion.clone())
      for (let j = 0; j < 4; j++) {
        const { f, anchor: goal, locked } = states[j]
        const b = pos(f.knee),
          left = pos(f.hip).sub(b),
          right = pos(f.link).sub(b)
        const angle = (left.angleTo(right) * 180) / Math.PI
        const side = left.cross(right).dot(new V(forward.z, 0, -forward.x)) * (f.front ? 1 : -1)
        for (const data of rows) {
          if (side <= 0) data.reverse++
          if (f.front) {
            data.min = Math.min(data.min, angle)
            data.max = Math.max(data.max, angle)
          }
        }
        if (take.heading && (!take.M || (i + 1) * take.dt <= take.M.wind)) {
          const outward = new V(forward.z, 0, -forward.x).multiplyScalar(j % 2 ? -1 : 1)
          const margin = Math.min(
            ...[f.knee, f.link, f.toe].map((o) => pos(o).sub(player.root.position).dot(outward)),
          )
          row.minSide = Math.min(row.minSide, margin)
          if (margin <= 0) row.crossed++
          if (!locked && anchor[j]) row.steps[j]++
        }
        if (take.path && i >= take.landing && locked && !anchor[j]) row.steps[j]++
        // 滑行掌仍驗證貼地及跟隨誤差，跨格漂移只量鎖定窗。
        if (states[j].sliding) anchor[j] = null
        if (!locked && !states[j].sliding) {
          anchor[j] = null
          continue
        }
        let l = Infinity,
          n = 0,
          m = 0,
          y = 0,
          z = 0,
          Y = 0,
          Z = 0
        const p = new V()
        for (const a of f.probes) {
          player.vertex(a, v)
          l = Math.min(l, v.y - ground(v.x, v.z))
          p.add(v)
          if (a.bind.z >= basis[j]) {
            n++
            y += v.y
            z += v.dot(forward)
          } else {
            m++
            Y += v.y
            Z += v.dot(forward)
          }
        }
        p.divideScalar(n + m)
        // 依靜姿掌心切成兩半，量前、後半掌連線與趾骨的仰角。
        // 仰角相對當地地面。高度突變代表階緣，兩側踏面均為水平。
        const slope = Math.atan(
          (ground(p.x + 0.05 * forward.x, p.z + 0.05 * forward.z) -
            ground(p.x - 0.05 * forward.x, p.z - 0.05 * forward.z)) /
            0.1,
        )
        const baseAngle = Math.abs(slope) < 0.4 ? (slope * 180) / Math.PI : 0
        const deg = (Math.atan2(y / n - Y / m, z / n - Z / m) * 180) / Math.PI
        const toe =
          (Math.asin(v.set(0, 0, 1).applyQuaternion(f.toe.getWorldQuaternion(new T.Quaternion())).y) *
            180) /
          Math.PI
        const localZ = p.dot(forward) - player.root.position.dot(forward)
        if (anchor[j] && take.speed) row.feet[j].speeds.push((previous[j] - localZ) / take.dt)
        previous[j] = localZ
        anchor[j] ??= p
        for (const data of rows) {
          const a = data.feet[j]
          a.count++
          a.gap = Math.max(l, a.gap)
          a.pitch = Math.max(deg - baseAngle, a.pitch)
          a.toe = Math.max(toe - baseAngle, a.toe)
          a.drift = Math.max(a.drift, Math.hypot(p.x - anchor[j].x, p.z - anchor[j].z))
          a.residual = Math.max(a.residual, Math.hypot(p.x - goal.x, p.z - goal.z))
        }
        if (states[j].sliding) anchor[j] = null
      }
    }
    if (take.M && Math.abs(row.travel - take.dist - (take.path?.at(-1) || 0)) > 1e-6) throw Error(take.name)
  }
  for (const [name, r] of Object.entries(results)) {
    for (const foot of r.feet) {
      const a = foot.speeds.sort((a, b) => a - b)
      foot.speed = a[Math.floor(a.length / 2)]
      delete foot.speeds
    }
    const max = (k) => Math.max(...r.feet.map((f) => f[k]))
    const test = cases.find((t) => t.name === name)
    const speed = test?.heading ? null : test?.speed
    const pass =
      (!test?.heading || (!r.crossed && !r.air && (test.M || r.steps.every((n) => n > 0)))) &&
      (!test?.path || (!r.air && r.steps.every((n) => n > 0))) &&
      (!name.startsWith('階') || r.rear <= (test.dt > 0.025 ? 73.61 : 54.56)) &&
      r.low >= 0 &&
      r.cross === 0 &&
      r.reverse === 0 &&
      max('gap') < 0.01 &&
      max('drift') < 0.02 &&
      max('residual') < 0.02 &&
      max('pitch') <= 8 &&
      max('toe') <= 8 &&
      r.feet.every((f) => f.count > 0 && (!speed || Math.abs(f.speed / speed - 1) < 0.05))
    if (!pass) process.exitCode = 1
    console.log(
      s,
      name,
      pass ? '通過' : '失敗',
      ...(test?.heading ? [r.crossed, r.minSide.toFixed(3), r.steps.join('/')] : []),
      r.frames,
      r.cross,
      r.reverse,
      ...[
        r.low * 1000,
        max('gap') * 1000,
        max('drift') * 1000,
        max('residual') * 1000,
        max('pitch'),
        max('toe'),
        r.min,
        r.max,
        r.jump,
        r.travel,
      ].map((x) => +x.toFixed(4)),
    )
  }
  if (process.argv[2])
    fs.writeFileSync(process.argv[2] + '/' + s + '.json', JSON.stringify(results, null, 2) + '\n')
}
