// 對兩段已切出的母片重新定時，未收錄的首尾以戰鬥站姿、腰部帶動與回擺補作。
import fs from 'node:fs'
import { Quaternion as Q, Vector3 as V, Bone } from 'three'
const [src, dest] = process.argv.slice(2)
const read = (p) => JSON.parse(fs.readFileSync(p))
const base = read(new URL('../../../cc/base_m.json', import.meta.url))
const idle = read(new URL('../../../c/hero_meshy.json', import.meta.url)).MH_IDLE
const clips = read(src)
const clamp = (u) => Math.max(0, Math.min(1, u))
function blend(u) {
  u = clamp(u)
  return u * u * (3 - 2 * u)
}
const yaw = (a) => new Q().setFromAxisAngle(new V(0, 1, 0), a)
const rig = base.nodes.map((n) => {
  const b = new Bone()
  b.name = n.name.replaceAll(':', '')
  if (n.translation) b.position.fromArray(n.translation)
  if (n.rotation) b.quaternion.fromArray(n.rotation)
  if (n.scale) b.scale.fromArray(n.scale)
  return b
})
base.nodes.forEach((n, i) => n.children?.forEach((k) => rig[i].add(rig[k])))
const root = rig[base.scenes[0].nodes[0]]
const bone = (n) => root.getObjectByName('mixamorig' + n)
const world = (b) => b.getWorldPosition(new V())
const rotation = (b) => b.getWorldQuaternion(new Q())
function sample(clip, key, i) {
  const t = clip.tracks.find((t) => t.name === key)
  const a = Math.min(t.times.length - 1, Math.max(0, i)),
    j = Math.floor(a),
    k = Math.ceil(a)
  const q = key.endsWith('.quaternion')
  if (q)
    return new Q()
      .fromArray(t.values, 4 * j)
      .normalize()
      .slerp(new Q().fromArray(t.values, 4 * k).normalize(), a - j)
  return new V()
    .fromArray(t.values, 3 * j)
    .lerp(new V().fromArray(t.values, 3 * k), a - j)
    .multiplyScalar(1.7)
}
for (const t of idle.tracks) {
  const [n, p] = t.name.split('.')
  root.getObjectByName(n)[p].copy(sample(idle, t.name, 0))
}
root.updateMatrixWorld(true)
const legs = ['Left', 'Right'].map((s) => {
  const a = bone(s + 'UpLeg'),
    b = bone(s + 'Leg'),
    c = bone(s + 'Foot')
  return {
    a,
    b,
    c,
    foot: world(c),
    q: rotation(c),
    knee: world(b)
      .sub(world(a))
      .projectOnPlane(world(c).sub(world(a)).normalize())
      .normalize(),
    l: b.position.length() * a.getWorldScale(new V()).x,
    m: c.position.length() * b.getWorldScale(new V()).x,
  }
})
function aim(a, b, target) {
  const p = world(a)
  const q = new Q().setFromUnitVectors(world(b).sub(p).normalize(), target.clone().sub(p).normalize())
  a.quaternion.copy(rotation(a.parent).invert().multiply(q).multiply(rotation(a))).normalize()
}
// 以站姿膝蓋決定彎曲面，兩段定長解到原腳踝，再還原腳掌朝向。
function pin({ a, b, c, foot, q, knee, l, m }) {
  const p = world(a),
    axis = foot.clone().sub(p),
    d = axis.length()
  axis.normalize()
  const x = (l * l - m * m + d * d) / (2 * d),
    h = Math.sqrt(Math.max(0, l * l - x * x))
  const pole = knee.clone().projectOnPlane(axis).normalize()
  aim(a, b, p.addScaledVector(axis, x).addScaledVector(pole, h))
  aim(b, c, foot)
  c.quaternion.copy(rotation(b).invert().multiply(q)).normalize()
}
for (const [name, clip] of Object.entries(clips)) {
  const jump = name === 'MH_JUDGE',
    N = jump ? 34 : 31
  const tracks = clip.tracks.map((t) => ({ ...t, times: [], values: [] }))
  for (let i = 0; i <= N; i++) {
    const key = jump ? Math.max(0, (i - 2) * 0.993) : Math.min(27, 16 + i * 1.018)
    const w = jump ? blend(i / 4) * (1 - blend((i - 18) / 11)) : blend(i / 6) * (1 - blend((i - 14) / 12))
    const air = jump ? blend(i / 4) * (1 - blend((i - 9) / 4)) : 0
    const hip = bone('Hips')
    for (const t of tracks) {
      const [n, p] = t.name.split('.'),
        b = root.getObjectByName(n)
      const r = sample(idle, t.name, 0)
      const leg = /UpLeg|Leg|Foot|Toe/.test(n)
      const mix = leg || b === hip ? air : w
      if (p === 'quaternion')
        b.quaternion.copy(r.slerp(sample(clip, t.name, !jump && i < 6 ? 22 : key), mix))
      else b.position.copy(r)
    }
    const travel = jump && i < 13 ? Math.sin((Math.PI * i) / 13) : 0
    const dip = jump
      ? blend((i - 10) / 4) * (1 - blend((i - 14) / 12))
      : blend(i / 8) * (1 - blend((i - 11) / 14))
    hip.position.y += travel * 0.46 + (jump && i === 1 ? 0.115 : 0) - 0.061 * dip
    hip.position.x += dip * (jump ? -0.025 : 0.025)
    hip.position.z += dip * 0.03
    // 收割的第二次橫掃接近原切片尾端，延伸腰轉讓劍越過正前再收回。
    const extra = jump ? 0 : 1.05 * blend((i - 9) / 5) * (1 - blend((i - 14) / 10))
    const orientation = sample(idle, 'mixamorigHips.quaternion', 0).slerp(
      sample(clip, 'mixamorigHips.quaternion', key),
      w,
    )
    const torso = yaw(extra).multiply(orientation)
    if (!jump) hip.quaternion.slerp(torso, 0.1)
    bone('Spine').quaternion.premultiply(hip.quaternion.clone().invert().multiply(torso))
    if (!air) for (const leg of legs) pin(leg)
    for (const t of tracks) {
      const [n, p] = t.name.split('.'),
        v = root.getObjectByName(n)[p].clone()
      if (p === 'position') v.multiplyScalar(1 / 1.7)
      else if (i && v.dot(new Q().fromArray(t.values, i * 4 - 4)) < 0)
        v.fromArray(v.toArray().map((x) => -x))
      t.times.push(+(i / 30).toFixed(4))
      t.values.push(...v.toArray().map((x) => +x.toFixed(7)))
    }
  }
  clip.duration = tracks[0].times.at(-1)
  clip.tracks = tracks
}
fs.writeFileSync(dest, JSON.stringify(clips))
