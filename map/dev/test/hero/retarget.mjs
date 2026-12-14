// 在根目錄用 node map/dev/test/hero/retarget.mjs 產生 Markdown 比對表。需 three@0.128.0。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from 'three'
import decoder from '../../../cc/meshopt_decoder.js'
import { femaleMeshyParser } from '../../animation/hero_retarget.mjs'

const read = path => readFileSync(new URL('../../../' + path, import.meta.url))
const clips = JSON.parse(read('c/hero_meshy.json'))
await decoder.ready

// 只讀底模的頂點、蒙皮、三角形和反綁定矩陣，略過貼圖和內附動畫。
function geometry(g) {
  const data = read('cc/' + g.buffers[0].uri)
  function attribute(index) {
    const a = g.accessors[index], view = g.bufferViews[a.bufferView]
    const ext = view.extensions?.EXT_meshopt_compression
    const bytes = new Uint8Array(view.byteLength)
    if (ext) {
      decoder.decodeGltfBuffer(bytes, ext.count, ext.byteStride,
        data.subarray(ext.byteOffset, ext.byteOffset + ext.byteLength), ext.mode, ext.filter)
    } else bytes.set(data.subarray(view.byteOffset, view.byteOffset + view.byteLength))
    const Type = { 5121: Uint8Array, 5123: Uint16Array, 5126: Float32Array }[a.componentType]
    return new Type(bytes.buffer, a.byteOffset || 0)
  }
  const p = g.meshes[0].primitives[0], skin = g.skins[0]
  return {
    xyz: attribute(p.attributes.POSITION), indices: attribute(p.indices),
    joints: attribute(p.attributes.JOINTS_0), weights: attribute(p.attributes.WEIGHTS_0),
    inverse: attribute(skin.inverseBindMatrices),
  }
}

// 在靜止姿勢建立軀幹的包圍盒樹，每格依蒙皮後的頂點更新範圍。
function tree(faces) {
  const box = new T.Box3()
  if (faces.length <= 8) return { box, faces }
  const size = new T.Vector3()
  for (const f of faces) box.expandByPoint(f[0])
  box.getSize(size)
  const axis = size.x > size.y && size.x > size.z ? 'x' : size.y > size.z ? 'y' : 'z'
  faces.sort((a,b) => a[0][axis] - b[0][axis])
  const mid = faces.length >> 1
  return { box, left: tree(faces.slice(0,mid)), right: tree(faces.slice(mid)) }
}
function refit(node) {
  const box = node.box.makeEmpty()
  if (node.faces) {
    for (const f of node.faces) for (const p of f) box.expandByPoint(p)
  } else box.union(refit(node.left)).union(refit(node.right))
  return box
}

const ray = new T.Ray(), hit = new T.Vector3(), bounds = new T.Box3()
function crosses(a,b) {
  for (let i = 0; i < 3; i++) {
    ray.origin.copy(a[i])
    ray.direction.subVectors(a[(i+1)%3], a[i])
    const length = ray.direction.length()
    ray.direction.normalize()
    if (ray.intersectTriangle(b[0],b[1],b[2],false,hit)) {
      const d = ray.origin.distanceTo(hit)
      if (d > 1e-6 && d < length - 1e-6) return true
    }
  }
  return false
}
function intersects(node, arm) {
  if (!bounds.intersectsBox(node.box)) return false
  if (!node.faces) return intersects(node.left, arm) || intersects(node.right, arm)
  return node.faces.some(face => crosses(arm, face) || crosses(face, arm))
}

function armTest(g, bones) {
  const {xyz, indices, joints, weights, inverse} = geometry(g)
  const skin = g.skins[0].joints.map((index,i) => ({
    bone: bones[index], inv: new T.Matrix4().fromArray(inverse, i*16), matrix: new T.Matrix4(),
  }))
  const points = [], arms = [], torso = []
  // 三頂點各有至少 75% 權重屬同一區，排除腋下共用接縫、肩帶與手指。
  for (let i = 0; i < xyz.length/3; i++) {
    let body = 0, arm = 0
    for (let k = i*4; k < i*4+4; k++) {
      const name = skin[joints[k]].bone.name
      if (/^mixamorig(Hips|Spine[12]?)$/.test(name)) body += weights[k]
      if (/(Left|Right)(Arm|ForeArm|Hand)$/.test(name)) arm += weights[k]
    }
    const group = body >= .75 ? torso : arm >= .75 ? arms : null
    if (group) points[i] = { i, group, v: new T.Vector3().fromArray(xyz,i*3) }
  }
  for (let i = 0; i < indices.length; i += 3) {
    const a = points[indices[i]], b = points[indices[i+1]], c = points[indices[i+2]]
    if (a && a.group === b?.group && a.group === c?.group) a.group.push([a.v,b.v,c.v])
  }
  assert(arms.length && torso.length)
  const root = tree(torso), tmp = new T.Vector3(), samples = points.filter(Boolean)
  return () => {
    for (const s of skin) s.matrix.multiplyMatrices(s.bone.matrixWorld, s.inv)
    for (const {i,v} of samples) {
      v.setScalar(0)
      for (let k = i*4; k < i*4+4; k++) {
        if (weights[k]) v.addScaledVector(tmp.fromArray(xyz,i*3).applyMatrix4(skin[joints[k]].matrix), weights[k])
      }
    }
    refit(root)
    for (const face of arms) {
      bounds.setFromPoints(face)
      if (intersects(root, face)) return true
    }
    return false
  }
}

function skeleton(g) {
  const bones = g.nodes.map(n => {
    const b = new T.Bone()
    b.name = n.name.replaceAll(':','')
    if (n.translation) b.position.fromArray(n.translation)
    if (n.rotation) b.quaternion.fromArray(n.rotation)
    if (n.scale) b.scale.fromArray(n.scale)
    return b
  })
  g.nodes.forEach((n,i) => n.children?.forEach(j => bones[i].add(bones[j])))
  const root = bones[g.scenes[g.scene].nodes[0]]
  const byName = new Map(bones.map(b => [b.name,b]))
  const toes = ['Left','Right'].map(side => byName.get('mixamorig'+side+'ToeBase'))
  const intersectsBody = armTest(g,bones)
  root.updateMatrixWorld(true)
  assert(!intersectsBody(), '靜止姿勢出現相交')
  const rest = bones.map(b => b.quaternion.clone())
  return clip => {
    bones.forEach((b,i) => b.quaternion.copy(rest[i]))
    const updates = clip.tracks.map(t => {
      const [name, prop] = t.name.split('.')
      const target = byName.get(name)[prop], curve = t.createInterpolant()
      return time => {
        target.fromArray(curve.evaluate(time))
        if (prop === 'quaternion') target.normalize()
      }
    })
    function pose(time) {
      for (const update of updates) update(time)
      root.updateMatrixWorld(true)
    }
    // T3 的 960 Hz、兩端都在各腳最低點上方 2 cm 內、後移為正。
    const n = Math.ceil(clip.duration * 960)
    const samples = [[],[]]
    for (let i=0; i<=n; i++) {
      pose(clip.duration * i / n)
      toes.forEach((toe,j) => samples[j].push(new T.Vector3().setFromMatrixPosition(toe.matrixWorld)))
    }
    const feet = samples.map(list => {
      const min = Math.min(...list.map(v => v.y))
      let count = 0, back = 0
      for (let i=1; i<=n; i++) {
        if (Math.max(list[i-1].y,list[i].y) > min + .02) continue
        count++
        back += list[i-1].z - list[i].z
      }
      assert(count && Number.isFinite(min+back), clip.name)
      return { min, back, time: count * clip.duration / n }
    })
    const times = clip.tracks.reduce((a,t) => t.times.length > a.length ? t.times : a, [])
    let collisions = 0
    for (const time of times) {
      pose(time)
      if (intersectsBody()) collisions++
    }
    const [l,r] = feet
    return [100*l.min,100*r.min,l.back/l.time,r.back/r.time,
      (l.back+r.back)/(l.time+r.time),collisions,times.length]
  }
}

const male = JSON.parse(read('cc/base_m.json')), female = JSON.parse(read('cc/base_f.json'))
const measureM = skeleton(male), measureF = skeleton(female)
const parse = femaleMeshyParser(T,male,female)
const hip = 'mixamorigHips.position'
const hipHeight = g => g.nodes.find(n => n.name === 'mixamorig:Hips').translation[1]
// 用男性靜止旋轉合成單格片段，轉換後應逐骨對回女性靜止姿勢（q 與 -q 等價）。
const rotations = g => new Map(g.nodes.map(n =>
  [n.name.replaceAll(':',''), n.rotation ?? [0,0,0,1]]))
const from = rotations(male), to = rotations(female)
const names = new Set(Object.values(clips).flatMap(c => c.tracks.map(t => t.name)))
const tracks = [...names].filter(n => n.endsWith('.quaternion')).map(name => ({
  name, type: 'quaternion', times: [0], values: from.get(name.split('.')[0]),
}))
const restClip = parse({ name: 'rest', duration: 0, tracks })
let maxAngle = 0
for (const t of restClip.tracks) {
  const target = new T.Quaternion().fromArray(to.get(t.name.split('.')[0])).normalize()
  const actual = new T.Quaternion().fromArray(t.values).normalize()
  maxAngle = Math.max(maxAngle, target.angleTo(actual))
}
assert(maxAngle < 1e-6, '靜止旋轉誤差超標')
console.log('靜止旋轉 ' + tracks.length + ' 骨，最大角差 ' + maxAngle.toExponential(3) + ' rad。')
console.log('男 / 女（女減男）。腳趾速度按踩地時間加權，手臂與軀幹相交以原片格數統計。\n')
console.log('| 片段 | 左最低 cm | 右最低 cm | 左後移 m/s | 右後移 m/s | 加權 m/s | 相交格 | 總格數 |')
console.log('|---|---:|---:|---:|---:|---:|---:|---:|')
for (const [name,json] of Object.entries(clips)) {
  const m = T.AnimationClip.parse(json), f = parse(json)
  assert.equal(m.duration,f.duration)
  assert.equal(m.tracks.length,f.tracks.length)
  for (const [i,track] of m.tracks.entries()) {
    const t = f.tracks[i]
    assert.equal(track.name,t.name)
    assert.deepEqual(track.times,t.times)
    if (t.name === hip) {
      for (let j=0; j<t.values.length; j++) {
        assert(Math.abs(t.values[j]-track.values[j]*hipHeight(female)/.4316) < 1e-6)
        track.values[j] *= hipHeight(male)/.4316
      }
    } else {
      const prev = new T.Quaternion(), q = new T.Quaternion()
      for (let j=0; j<t.values.length; j+=4) {
        q.fromArray(t.values,j)
        assert(Math.abs(q.length()-1)<1e-6 && (!j || q.dot(prev)>=0),name+' '+t.name)
        prev.copy(q)
      }
    }
  }
  const a = measureM(m), b = measureF(f)
  const row = a.slice(0,6).map((v,i) => {
    const fmt = x => x.toFixed(i === 5 ? 0 : i < 2 ? 2 : 3).replace(/^-0(\.0+)$/, '0$1')
    return fmt(v)+' / '+fmt(b[i])+' ('+fmt(b[i]-v)+')'
  })
  console.log('| '+name+' | '+row.join(' | ')+' | '+a[6]+' |')
}
assert.deepEqual(clips, JSON.parse(read('c/hero_meshy.json')))
