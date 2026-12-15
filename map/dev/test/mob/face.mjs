// 固定靜姿範圍和頭骨座標。修前、肩骨隔離實驗與修後共用完全相同的骨架。
import assert from 'node:assert/strict'
import { make, T } from './model.mjs'
import { headCheck } from './head.mjs'
import { takes } from './take.mjs'
import { chestFit } from '../../animation/mob_head.mjs'

const { rig } = await make('boar')
const skin = rig.skin,
  { bones, boneInverses } = skin.skeleton
const original = skin.geometry.attributes
const { step, list } = takes(T, rig, 'boar')
const fixed = skin.geometry.attributes
const oldWeights = original.skinWeight.array.slice()
chestFit(oldWeights)
const head = bones.find((b) => b.name === 'head')
const chest = bones.findIndex((b) => b.name === 'chest')
const limb = bones.map((b) => /^(clavicle|front)/.test(b.name))
const v = new T.Vector3(),
  inv = new T.Matrix4().copy(head.matrixWorld).invert()
const vertices = []
const regions = [
  { name: '臉與下顎', contains: (y, z) => z >= 0.65 && y <= 0.3 },
  { name: '口鼻', contains: (y, z) => z >= 0.75 },
  { name: '臉側過渡帶', contains: (y, z) => z >= 0.6 && z < 0.65 && Math.abs(y) <= 0.15 },
]
for (const region of regions) region.points = []
for (let i = 0; i < fixed.position.count; i++) {
  const p = new T.Vector3().fromBufferAttribute(fixed.position, i)
  const bind = p.clone().applyMatrix4(skin.bindMatrix)
  function sample(indices, w, remove = false) {
    let sum = 0,
      influence = 0
    const weights = []
    for (let j = i * 4; j < i * 4 + 4; j++) {
      if (!w[j]) continue
      sum += w[j]
      let k = indices[j]
      if (limb[k]) {
        influence += w[j]
        if (remove) k = chest
      }
      weights.push({ bone: bones[k], w: w[j] / 255, p: bind.clone().applyMatrix4(boneInverses[k]) })
    }
    assert.equal(sum, 255)
    return { weights, influence, peak: 0 }
  }
  const pre = sample(original.skinIndex.array, oldWeights)
  const post = sample(fixed.skinIndex.array, fixed.skinWeight.array)
  post.p = rig.vertex(post, new T.Vector3())
  vertices.push(post)
  const versions = [pre, sample(original.skinIndex.array, oldWeights, true), post]
  const point = { i, versions, rest: rig.vertex(pre, new T.Vector3()).applyMatrix4(inv) }
  for (const region of regions) if (region.contains(p.y, p.z)) region.points.push(point)
}
const regionCheck = headCheck(T, skin, vertices, true)
const hits = regionCheck.init(),
  inside = regionCheck.inside()
const face = [...new Set(regions.flatMap((r) => r.points))]
for (const r of regions)
  console.log(
    r.name,
    r.points.length,
    '帶前肢權重 前／後',
    ...[0, 2].map((k) => r.points.filter((p) => p.versions[k].influence).length),
  )
console.log('修前／僅隔離前肢／修後，各列為頂點峰值的 P50、P95、最大值 mm 與最差索引')
for (const speed of [0.9, 1.5, 'D']) {
  const take = speed === 'D' ? list.find((t) => t.name === 'D') : { speed, dt: 1 / 60, n: 180 }
  for (const item of face) for (const a of item.versions) a.peak = 0
  for (let i = 0; i < take.n; i++) {
    step(take, i)
    if (speed === 'D' && (i < 67 || i > 128)) continue
    for (const a of vertices) rig.vertex(a, a.p)
    assert.equal(hits() + inside(), 0, '頭部交叉 ' + speed + ' 第 ' + i + ' 格')
    inv.copy(head.matrixWorld).invert()
    for (const item of face)
      for (const a of item.versions) {
        const mm = rig.vertex(a, v).applyMatrix4(inv).distanceTo(item.rest) * rig.root.scale.x * 1000
        a.peak = Math.max(a.peak, mm)
      }
  }
  for (const { name, points } of regions) {
    const data = [0, 1, 2].map((k) => {
      const arr = points.slice().sort((a, b) => a.versions[k].peak - b.versions[k].peak)
      const at = (p) => arr[Math.ceil(p * arr.length) - 1].versions[k].peak
      return [...[0.5, 0.95, 1].map((f) => +at(f).toFixed(2)), arr.at(-1).i]
    })
    console.log(speed, name, JSON.stringify(data))
    assert(data[2][1] < data[0][1] && data[2][2] < data[0][2])
  }
}
