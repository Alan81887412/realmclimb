import test from 'node:test'
import assert from 'node:assert/strict'
import { remapJoints, bodyMesh, createCloakWear } from './cloak_wear.mjs'

test('披肩骨名換成主角骨架索引，找不到的退回 Spine2', () => {
  const bones = ['mixamorigHips', 'mixamorigSpine', 'mixamorigSpine2', 'mixamorigLeftArm'].map((name) => ({ name }))
  assert.deepEqual(remapJoints(['mixamorigLeftArm', 'mixamorigSpine', 'mixamorigNope'], bones), [3, 1, 2])
})

test('身體 mesh 取骨頭 50 根以上、頂點最多的蒙皮 mesh（不會抓到頭髮或劍）', () => {
  const mk = (n, bones, skinned = true) => ({ isSkinnedMesh: skinned, skeleton: { bones: Array(bones) }, geometry: { attributes: { position: { count: n } } } })
  const hair = mk(30000, 3), body = mk(19530, 66), sword = mk(500, 0, false)
  const root = { traverse: (fn) => [hair, body, sword].forEach(fn) }
  assert.equal(bodyMesh(root), body)
  assert.equal(bodyMesh(null), null)
})

test('換角取消尚未完成的披肩載入，重複同步與移除不重複釋放', async () => {
  let resolve, disposed = 0, detached = 0
  const loader = class { load(url, ok) { resolve = ok } }
  const wear = createCloakWear({ GLTFLoader: loader }, 'cloak.glb')
  const root = { userData: {}, traverse: () => assert.fail('舊角色不應再找骨架') }
  wear.apply(root, 'f', true)
  wear.apply(root, 'f', false)
  resolve({})
  await wear.load()
  assert.equal(root.userData.cloakWant, null)
  assert.equal(wear.worn(root), false)

  const mesh = { parent: { remove() { detached++ } }, geometry: { dispose() { disposed++ } } }
  const original = {}, hair = { geometry: {} }
  let released = 0
  root.userData.cloak = { mesh, sex: 'f', hair, original, bent: { dispose() { released++ } } }
  wear.apply(root, 'f', true, hair)
  assert.equal(released, 0)
  wear.apply(root, 'f', false)
  wear.apply(root, 'f', false)
  assert.equal(hair.geometry, original)
  assert.deepEqual([detached, disposed, released], [1, 1, 1])
})
