// seg.py 之後依序校正，每次都讀取上一階段的輸出與對應的攝影棚結果。
import fs from 'node:fs'
import { Vector3 as V, Quaternion as Q, Bone } from 'three'
const [stage, source, folder, dest] = process.argv.slice(2)
const read = (f) => JSON.parse(fs.readFileSync(f))
const clips = read(source)
const suffix = { arms: 'fit', wrist: 'wrist', floor: '', grip: 'wrist', extra: 'extra' }[stage]
if (!suffix && stage !== 'floor') throw Error('校正階段應為 arms、wrist、grip、extra 或 floor')
const load = (sex) => (stage === 'grip' ? null : read(folder + '/' + sex + suffix + '.json'))
const m = load('m'),
  f = load('f')
// 倒地末段右手原先會壓在頭下，改讓右臂攤開，劍沿地面斜向外。
// 骨長、倒下的時間與原片肩膀的旋轉不變，只處理肩以下三節。
function fall(c) {
  const g = read(new URL('../../../cc/base_m.json', import.meta.url))
  const bones = g.nodes.map((n) => {
    const b = new Bone()
    b.name = n.name.replaceAll(':', '')
    if (n.translation) b.position.fromArray(n.translation)
    if (n.rotation) b.quaternion.fromArray(n.rotation)
    if (n.scale) b.scale.fromArray(n.scale)
    return b
  })
  g.nodes.forEach((n, i) => n.children?.forEach((j) => bones[i].add(bones[j])))
  const root = bones[g.scenes[g.scene].nodes[0]]
  const hand = new V(0, 0, 1).applyQuaternion(new Q(-0.00058, 0.10166, 0.08958, 0.99078).invert())
  for (let i = 56; i < c.tracks.find((t) => t.name.endsWith('.position')).times.length; i++) {
    for (const t of c.tracks) {
      const [name, p] = t.name.split('.'),
        b = bones.find((o) => o.name === name)
      const k = t.times.length === 1 ? 0 : i
      if (p === 'quaternion') b.quaternion.fromArray(t.values, k * 4).normalize()
    }
    const u = Math.min(1, (i - 56) / 8),
      w = u * u * (3 - 2 * u)
    function aim(n, d, axis = new V(0, 1, 0)) {
      const t = c.tracks.find((t) => t.name === 'mixamorigRight' + n + '.quaternion')
      const b = bones.find((o) => o.name === t.name.split('.')[0])
      root.updateMatrixWorld()
      const parent = b.parent.getWorldQuaternion(new Q())
      const from = axis.clone().applyQuaternion(b.quaternion).applyQuaternion(parent).normalize()
      const delta = new Q().setFromUnitVectors(from, d.normalize())
      const q = parent.clone().invert().multiply(delta).multiply(parent).multiply(b.quaternion)
      b.quaternion
        .slerp(q, w)
        .normalize()
        .toArray(t.values, i * 4)
    }
    aim('Arm', new V(-1, -0.23, -0.35))
    aim('ForeArm', new V(-0.3, -0.15, 1))
    aim('Hand', new V(0.21, -0.02, 1), hand)
  }
}
const grid = [new V()]
for (const deg of [7, 15, 25, 36])
  for (let i = 0; i < 8; i++)
    grid.push(new V(Math.cos((i * Math.PI) / 4), 0, Math.sin((i * Math.PI) / 4)).multiplyScalar(deg))
// 動態規劃選同一條兩性共用的低成本角度曲線。相鄰鍵跳動與接觸都會增加成本。
if (stage === 'extra') grid.length = 17
function smooth(rows) {
  let prev = grid.map(() => 0)
  const paths = rows.map((row) => {
    const choices = []
    prev = row.map((cost, i) => {
      let val = Infinity
      for (let j = 0; j < grid.length; j++) {
        const n = prev[j] + grid[i].distanceToSquared(grid[j]) * 9
        if (n < val) {
          val = n
          choices[i] = j
        }
      }
      return cost + val
    })
    return choices
  })
  let k = prev.indexOf(Math.min(...prev))
  const best = paths
    .reverse()
    .map((path) => {
      const v = grid[k]
      k = path[k]
      return v
    })
    .reverse()
  return best.map((v, i) =>
    v
      .clone()
      .multiplyScalar(0.5)
      .addScaledVector(best[i - 1] || v, 0.25)
      .addScaledVector(best[i + 1] || v, 0.25)
      .toArray(),
  )
}
for (const [name, c] of Object.entries(clips)) {
  const N = Math.round(c.duration * 30) + 1
  const hip = c.tracks.find((t) => t.name.endsWith('.position'))
  if (hip.times.length !== N) throw Error(name)
  function turn(n, a, b) {
    const t = c.tracks.find((t) => t.name === 'mixamorig' + n + '.quaternion')
    if (t.times.length !== N || a.length !== N || b.length !== N) throw Error(name)
    const path = smooth(a.map((row, i) => row.map((val, j) => 0.5 * (val + b[i][j]))))
    for (let i = 0; i < N; i++) {
      const v = new V().fromArray(path[i])
      if (!v.length()) continue
      const angle = ((v.length() * Math.PI) / 180) * 1.055
      const q = new Q()
        .fromArray(t.values, 4 * i)
        .multiply(new Q().setFromAxisAngle(v.normalize(), angle))
        .normalize()
      t.values.splice(i * 4, 4, ...q.toArray().map((x) => +x.toFixed(6)))
    }
  }
  if (stage === 'grip') {
    // 非持劍受擊改沿用持劍待機的握法，避免劍柄反向擠進前臂。
    if (['MH_HITH', 'MH_HITL'].includes(name)) {
      const hand = (t) => t.name.endsWith('RightHand.quaternion')
      const t = c.tracks.find(hand),
        idle = clips.MH_IDLE.tracks.find(hand)
      for (let i = 0; i < t.times.length; i++) t.values.splice(i * 4, 4, ...idle.values.slice(0, 4))
    }
  } else if (stage === 'extra') {
    if (!m[name]) continue
    turn('LeftArm', m[name][0], f[name][0])
    turn('RightArm', m[name][1], f[name][1])
  } else if (stage === 'arms') {
    turn('LeftArm', m[name][0], f[name][0])
    turn('RightArm', m[name][1], f[name][1])
    // 翻滾末端提早伸膝，以免低蹲切回待機時雙腿先伸直，骨盆還在低處。
    if (name === 'MH_ROLL')
      for (const t of c.tracks) {
        const idle = clips.MH_IDLE.tracks.find((u) => u.name === t.name)
        if (t.times.length !== N || !idle) continue
        for (let i = N - 9; i < N; i++) {
          const u = (i - N + 9) / 8,
            k = u * u * (3 - 2 * u)
          if (t === hip) {
            for (let j = 0; j < 3; j++) t.values[3 * i + j] += (idle.values[j] - t.values[3 * i + j]) * k
          } else
            new Q()
              .fromArray(t.values, i * 4)
              .slerp(new Q().fromArray(idle.values), k)
              .normalize()
              .toArray(t.values, i * 4)
        }
      }
    // 以男骨上臂局部座標的屈曲方向保留少許彎度。
    for (const side of ['Left', 'Right']) {
      const t = c.tracks.find((t) => t.name === 'mixamorig' + side + 'ForeArm.quaternion')
      const axis = new V(side === 'Left' ? 0.75 : -0.75, 0, 1).normalize()
      for (let i = 0; i < t.times.length; i++) {
        const q = new Q().fromArray(t.values, i * 4),
          d = new V(0, 1, 0).applyQuaternion(q),
          p = axis.dot(d)
        if (p < 0.095 && d.y > 0.85) {
          const aim = d
            .clone()
            .addScaledVector(axis, 0.095 - p)
            .normalize()
          q.premultiply(new Q().setFromUnitVectors(d.normalize(), aim))
            .normalize()
            .toArray(t.values, 4 * i)
        }
      }
    }
  } else if (stage === 'wrist') turn('RightHand', m[name], f[name])
  else if (stage === 'floor') {
    // 肘近伸直時，原片上臂與手腕各自突然反扭。沿上臂長軸消去跳變，
    // 再將補償穿過前臂移給腕部，保留整條鏈的旋轉乘積。
    if (name === 'MH_SPIN') {
      const track = (n) => c.tracks.find((t) => t.name === 'mixamorigRight' + n + '.quaternion').values
      const a = track('Arm'),
        b = track('ForeArm'),
        h = track('Hand')
      for (let i = 19 * 4; i < a.length; i += 4) {
        const prev = new Q().fromArray(a, i - 4).normalize(),
          next = new Q().fromArray(a, i).normalize()
        const d = next.clone().invert().multiply(prev)
        const twist = new Q(0, d.y, 0, d.w).normalize()
        const elbow = new Q().fromArray(b, i).normalize()
        next.multiply(twist).toArray(a, i)
        elbow
          .clone()
          .invert()
          .multiply(twist.invert())
          .multiply(elbow)
          .multiply(new Q().fromArray(h, i))
          .normalize()
          .toArray(h, i)
      }
    }
    if (name === 'MH_DEAD') fall(c)
    // 格擋受擊的左手保留持架，避開創角模型的臉。反作用仍由軀幹及持劍側傳遞。
    if (name === 'MH_BLOCKHIT') {
      for (const t of c.tracks)
        if (/Left(Shoulder|Arm|ForeArm|Hand)\.quaternion$/.test(t.name)) {
          const hold = clips.MH_BLOCK.tracks.find((x) => x.name === t.name)
          for (let i = 0; i < t.times.length; i++) {
            const a = Math.max(0, Math.min(1, (0.6 - t.times[i]) / 0.25))
            const q = new Q().fromArray(t.values, i * 4)
            q.slerp(new Q().fromArray(hold.values), 0.88 * a)
              .normalize()
              .toArray(t.values, i * 4)
          }
        }
    }
    if (m[name].length !== N || f[name].length !== N) throw Error(name)
    for (let i = 0; i < N; i++) {
      const y = Math.max(-m[name][i][0] / 1.7, -f[name][i][0] / 1.847)
      let dy = y + 0.001
      // 保留騰空，跳躍的根高度由地圖提供。接地前補回混合造成的高度差。
      if (name === 'MH_RUN' || name === 'MH_WALK' || name === 'MH_JUMP' || name === 'MH_JUDGE') dy = Math.max(0, dy)
      if (name === 'MH_JUMP_START' || name === 'MH_JUMP_AIR')
        dy = name === 'MH_JUMP_START' ? 0.021 * Math.max(0, 1 - i / 4) : 0.028 * Math.max(0, i - 11)
      if (name === 'MH_JUMP_LAND') dy += 0.029 * Math.max(0, 1 - i / 3)
      hip.values[i * 3 + 1] = +(hip.values[i * 3 + 1] + dy).toFixed(6)
    }
  }
}
// 同一旋轉有正負兩種寫法，翻滾回正後保持相鄰四元數在同一半球。
for (const c of Object.values(clips))
  for (const t of c.tracks)
    if (t.name.endsWith('.quaternion')) {
      const v = t.values
      for (let i = 4; i < v.length; i += 4)
        if (new Q().fromArray(v, i - 4).dot(new Q().fromArray(v, i)) < 0)
          for (let j = i; j < i + 4; j++) v[j] *= -1
    }
fs.writeFileSync(dest, JSON.stringify(clips))
