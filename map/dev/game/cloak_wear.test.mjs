import test from 'node:test'
import assert from 'node:assert/strict'
import { remapJoints, bodyMesh } from './cloak_wear.mjs'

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
