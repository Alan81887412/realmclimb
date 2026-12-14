import { lynxRig, boarRig } from '../../animation/species.mjs'
// 離線解碼與正式攝影棚共用 r128 骨架，略過材質。
import { wolfRig } from '../../animation/wolf_rig.mjs'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
const require = createRequire(import.meta.url)
const fs = require('fs'),
  T = (global.THREE = require('three'))
require('three/examples/js/loaders/GLTFLoader.js')
global.window = global
const read = (p) => JSON.parse(fs.readFileSync('map/' + p + '.json'))
const decoder = require(process.cwd() + '/map/cc/meshopt_decoder.js')
export async function load(s) {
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
  root.scale.setScalar((s === 'boar' ? 2.55 : 1.35) / Math.max(size.x, size.z))
  root.updateMatrixWorld(true)
  return { root, model }
}
assert.equal(T.REVISION, '128')
export { T, read, fs }
export async function make(s) {
  const { root, model } = await load(s)
  const sup = read('c/' + s + '_support')
  const species = { ...(s === 'boar' ? boarRig : lynxRig), ...sup.species }
  return { rig: wolfRig(T, root, read('c/' + s + '_meshy'), model, species) }
}
