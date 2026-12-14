// 在專案根目錄執行。將本檔複製到暫存目錄，於該目錄安裝 three@0.128.0，
// 再將基準提交的 map/dev/animation 放入暫存目錄下的 before 子目錄。
// 只略過材質與貼圖，實際解碼模型、蒙皮並套用遊戲的體長縮放。
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
const require = createRequire(import.meta.url)
const fs = require('fs'),
  T = (global.THREE = require('three'))
require('three/examples/js/loaders/GLTFLoader.js')
global.window = global
const read = (p) => JSON.parse(fs.readFileSync('map/' + p + '.json'))
const decoder = require(process.cwd() + '/map/cc/meshopt_decoder.js')
async function load(s) {
  const j = read('g/' + s)
  for (const b of j.buffers)
    if (b.uri)
      b.uri = 'data:application/octet-stream;base64,' + fs.readFileSync('map/g/' + b.uri).toString('base64')
  delete j.images
  delete j.textures
  delete j.materials
  for (const m of j.meshes) for (const p of m.primitives) delete p.material
  const { scene: model } = await new Promise((resolve, reject) =>
    new T.GLTFLoader().setMeshoptDecoder(decoder).parse(JSON.stringify(j), '', resolve, reject),
  )
  const root = new T.Group()
  root.add(model)
  const size = new T.Box3().setFromObject(model).getSize(new T.Vector3())
  root.scale.setScalar({ wolf: 2.87, boar: 2.55, lynx: 1.35 }[s] / Math.max(size.x, size.z))
  root.updateMatrixWorld(true)
  return { root, model }
}
const path = process.cwd() + '/map/dev/animation/'
const { boarRig, lynxRig, wolf } = await import(path + 'species.mjs')
const clips = { ...read('c/wolf_combat'), ...read('c/wolf_meshy') },
  support = read('c/wolf_support').clips
async function make(dir, s, config, actions, windows) {
  const { wolfRig } = await import(dir + 'wolf_rig.mjs'),
    { gait } = await import(dir + 'locomotion.mjs')
  const { root, model } = await load(s)
  if (config === renamed)
    model.traverse((o) => {
      if (o.isBone) o.name = key(o.name)
    })
  const rig = wolfRig(T, root, actions, model, config)
  console.log(
    s,
    rig.skin.skeleton.bones.length,
    rig.feet.map((f) => f.probes.length),
    rig.minY(),
  )
  if (windows) rig.g = gait(T, rig, windows)
  return rig
}
// 將所有骨名和步態名換成不含左右、前後資訊的代號，驗證沒有依賴灰狼命名。
const aliases = new Map()
function key(name) {
  if (!aliases.has(name)) aliases.set(name, 'k' + aliases.size)
  return aliases.get(name)
}
const renamed = structuredClone(wolf)
for (const f of Object.values(renamed.feet)) f.toe = key(f.toe)
renamed.neck = renamed.neck.map(key)
const actions = {},
  windows = {}
for (const role in renamed.clips) {
  const n = wolf.clips[role],
    id = key(n)
  renamed.clips[role] = id
  const action = (actions[id] = structuredClone(clips[n]))
  action.name = id
  for (const track of action.tracks) {
    const [bone, property] = track.name.split('.')
    track.name = key(bone) + '.' + property
  }
  if (support[n]) {
    const clip = (windows[id] = structuredClone(support[n]))
    clip.feet = Object.fromEntries(Object.entries(clip.feet).map(([name, w]) => [key(name), w]))
  }
}
for (const [s, config] of [
  ['boar', boarRig],
  ['lynx', lynxRig],
]) {
  const r = await make(path, s, config, read('c/' + s))
  for (const n of config.neck) assert(r.root.getObjectByName(n).isBone)
  r.sample(s + '_walk', 0.3)
  assert(Number.isFinite(r.minY()))
}
const a = await make('./before/', 'wolf', undefined, clips, support)
const b = await make(path, 'wolf', undefined, clips, support)
const c = await make(path, 'wolf', renamed, actions, windows)
const height = (x, z) => 0.07 * Math.sin(x) + 0.03 * Math.sin(z)
let aliasMax = 0,
  max = 0,
  count = 0,
  frame = 0
const bones = (r) => [r.root, ...r.skin.skeleton.bones]
const aa = bones(a),
  bb = bones(b),
  cc = bones(c)
assert.equal(aa.length, 42)
function values(o, out) {
  o.position.toArray(out, 0)
  o.quaternion.toArray(out, 3)
  o.scale.toArray(out, 7)
  o.matrixWorld.toArray(out, 10)
}
const x = new Float64Array(26),
  y = new Float64Array(26),
  z = new Float64Array(26)
const rigs = [a, b, c]
const seen = new Set()
for (const [speed, combat] of [[0], [1], [1.8, true], [3], [6], [8.4], [4], [1], [0]]) {
  for (let i = 0; i < 180; i++) {
    frame++
    for (const r of rigs) {
      const dt = 1 / 60,
        d = speed * dt,
        t = frame / 240
      const p = r.root.position
      p.x += Math.sin(t) * d
      p.z += Math.cos(t) * d
      r.root.rotation.y = t
      r.g.update(dt, d, height(p.x, p.z), height, combat)
      r.root.updateMatrixWorld(true)
    }
    assert.equal(c.g.name, key(a.g.name))
    assert.equal(c.g.phase, a.g.phase)
    seen.add(b.g.name)
    assert.equal(a.g.name, b.g.name)
    assert.equal(a.g.phase, b.g.phase)
    for (let j = 0; j < aa.length; j++) {
      values(aa[j], x)
      values(bb[j], y)
      values(cc[j], z)
      for (let k = 0; k < x.length; k++) {
        max = Math.max(max, Math.abs(x[k] - y[k]))
        aliasMax = Math.max(aliasMax, Math.abs(x[k] - z[k]))
        count++
      }
    }
    assert(max < 1e-6 && aliasMax < 1e-6)
  }
}
assert.equal(seen.size, 5)
console.log({ seen, max, aliasMax, count, frame })
