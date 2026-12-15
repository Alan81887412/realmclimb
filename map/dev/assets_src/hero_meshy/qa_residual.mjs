// 接在 qa_fix.mjs 後。預設校正 T22 四段上肢，--skills 只處理 T31 兩招。
import fs from 'node:fs'
import { Bone, Vector3 as V, Quaternion as Q } from 'three'
const [src, dest] = process.argv.slice(2)
if (!src || !dest) throw Error('請指定 qa_fix 輸出與目的檔')
const clips = JSON.parse(fs.readFileSync(src))
// T31 只將新技能合回已校正過的主檔，不二次混合 T22 舊段。
if (process.argv.includes('--skills')) {
  const library = JSON.parse(fs.readFileSync(new URL('../../../c/hero_meshy.json', import.meta.url)))
  const judge = clips.MH_JUDGE,
    reap = clips.MH_REAP
  if (judge?.duration !== 1.1333 || reap?.duration !== 1.0333) throw Error('技能取樣長度與校正格號不符')
  // 第 13 鍵稍晚放下雙足，讓第 27 個 60 Hz 步與躍進終點重合。
  const hip = judge.tracks.find((t) => t.name.endsWith('Hips.position'))
  hip.values[13 * 3 + 1] += 0.0118
  // 判定在兩個 30 Hz 鍵之間，補半格讓男體也在 0.45 秒進入接地窗。
  const mid = new V().fromArray(hip.values, 39).lerp(new V().fromArray(hip.values, 42), 0.5)
  mid.y -= 0.003
  hip.times.splice(14, 0, 0.45)
  hip.values.splice(42, 0, ...mid.toArray())
  // 回拉時男體右上臂末端和胸前還有一格交叉，沿兩性共用的上臂候選軸再開少許。
  const arm = reap.tracks.find((t) => t.name === 'mixamorigRightArm.quaternion').values
  const axis = new V(1, 0, 1).normalize()
  for (let i = 2; i <= 6; i++) {
    const q = new Q().setFromAxisAngle(axis, ((3 - Math.abs(i - 4)) * Math.PI) / 90)
    new Q()
      .fromArray(arm, i * 4)
      .multiply(q)
      .normalize()
      .toArray(arm, i * 4)
  }
  library.MH_JUDGE = judge
  library.MH_REAP = reap
  fs.writeFileSync(dest, JSON.stringify(library))
  process.exit(0)
}
const g = JSON.parse(fs.readFileSync(new URL('../../../cc/base_m.json', import.meta.url)))

// 保留受擊的脊椎與下肢反應，持劍側朝待機收束，格擋則兩側一起退回防禦姿勢。
function blend(key, src, w, side = 'Right') {
  const s = clips['MH_' + src]
  for (let t of clips['MH_' + key].tracks) {
    if (!new RegExp(side + '(Shoulder|Arm|ForeArm|Hand)\\.quaternion$').test(t.name)) continue
    const from = s.tracks.find((o) => o.name === t.name)
    for (let i = 0; i < t.times.length; i++) {
      new Q()
        .fromArray(t.values, 4 * i)
        .normalize()
        .slerp(new Q().fromArray(from.values, 4 * (i % from.times.length)).normalize(), w)
        .normalize()
        .toArray(t.values, i * 4)
    }
  }
}
blend('HITL', 'IDLE', 0.5)
blend('HITH', 'IDLE', 0.5)
for (let side of ['Left', 'Right']) blend('BLOCKHIT', 'BLOCK', 0.62, side)
blend('ROLL', 'IDLE', 0.74)
// 前臂沿長軸旋轉，抱頭前後平滑放開。
const tr = (c, n) => c.tracks.find((t) => t.name === 'mixamorigRight' + n + '.quaternion')
for (let [key, deg] of [
  ['ROLL', 60],
  ['BLOCKHIT', 9],
]) {
  let t = tr(clips['MH_' + key], 'ForeArm')
  for (let i = 0; i < t.times.length; i++) {
    const k = key === 'ROLL' ? Math.min(1, i / 8, (t.times.length - 1 - i) / 7) : 1
    new Q()
      .fromArray(t.values, 4 * i)
      .multiply(new Q().setFromAxisAngle(new V(0, 1, 0), ((deg * Math.PI) / 180) * k * k * (3 - 2 * k)))
      .normalize()
      .toArray(t.values, 4 * i)
  }
}

// 擋擊時兩上臂一同往前架，避開單播時胸前與臉側的交叉。
for (const side of ['Left', 'Right']) {
  const t = clips.MH_BLOCKHIT.tracks.find((t) => t.name === 'mixamorig' + side + 'Arm.quaternion')
  const open = new Q().setFromAxisAngle(new V(1, 0, 0), (-16 * Math.PI) / 180)
  for (let i = 0; i < t.values.length; i += 4)
    new Q().fromArray(t.values, i).multiply(open).normalize().toArray(t.values, i)
}

// 用男體母骨架算世界方向，再交給既有女體轉接。逆握把校正取自遊戲 HANDC。
const bones = g.nodes.map((n) => {
  let b = new Bone()
  b.name = n.name.replaceAll(':', '')
  if (n.translation) b.position.fromArray(n.translation)
  if (n.rotation) b.quaternion.fromArray(n.rotation)
  if (n.scale) b.scale.fromArray(n.scale)
  return b
})
g.nodes.forEach((n, i) => n.children?.forEach((j) => bones[i].add(bones[j])))
const root = bones[g.scenes[0].nodes[0]],
  b = (n) => bones.find((o) => o.name === 'mixamorig' + n)
function pose(n, i) {
  for (let t of clips[n].tracks) {
    let [name, p] = t.name.split('.')
    let obj = bones.find((o) => o.name === name)
    let k = t.times.length === 1 ? 0 : i
    if (p === 'position') obj.position.fromArray(t.values, 3 * k).multiplyScalar(1.7)
    else obj.quaternion.fromArray(t.values, 4 * k).normalize()
  }
  root.updateMatrixWorld()
}
let t = clips.MH_ROLL.tracks.find((t) => t.name.endsWith('RightHand.quaternion'))
for (let i = 6; i < 19; i++) {
  pose('MH_ROLL', i)
  let h = b('RightHand'),
    par = h.parent.getWorldQuaternion(new Q())
  let dir = new V(0, 0, 1)
    .applyQuaternion(new Q(-0.00058, 0.10166, 0.08958, 0.99078).invert())
    .applyQuaternion(h.getWorldQuaternion(new Q()))
    .normalize()
  let to = new V(-1, -0.6, 1.2).normalize(),
    q = par
      .clone()
      .invert()
      .multiply(new Q().setFromUnitVectors(dir, to))
      .multiply(par)
      .multiply(h.quaternion)
  let u = Math.min(1, (i - 5) / 6, (19 - i) / 6)
  h.quaternion
    .slerp(q, u * u * (3 - 2 * u))
    .normalize()
    .toArray(t.values, 4 * i)
}
// 四元數等價符號取與上一格同半球，避免匯出時誤判跳轉。
for (const key of ['MH_ROLL', 'MH_HITL', 'MH_HITH', 'MH_BLOCKHIT']) {
  for (const t of clips[key].tracks) {
    if (!t.name.endsWith('.quaternion')) continue
    const v = t.values
    for (let i = 4; i < v.length; i += 4) {
      if (new Q().fromArray(v, i - 4).dot(new Q().fromArray(v, i)) < 0)
        for (let j = i; j < i + 4; j++) v[j] = -v[j]
    }
  }
}
fs.writeFileSync(dest, JSON.stringify(clips))
