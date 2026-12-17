import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { createDetail } from '../../render/detail.mjs'

const T = createRequire(import.meta.url)(process.env.THREE || 'three')
const html = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8')

test('靜態來源保持次序，切檔、父層移動和串流換模會更新世界矩陣', () => {
  const scene = new T.Scene(), camera = new T.PerspectiveCamera()
  const items = [], detail = createDetail(T, scene, items)
  function model() {
    const root = new T.Group(), lod = new T.LOD()
    const near = new T.Group()
    near.add(new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial()))
    lod.addLevel(near, 0)
    lod.addLevel(new T.Group(), 30)
    root.add(lod)
    root.position.set(0, 0, -5)
    items.push({ lod })
    detail.addSource(root, lod)
    return { root, lod, near }
  }
  const a = model(), b = model(), other = new T.Group()
  scene.add(other)
  const c = model()
  assert.deepEqual(scene.children, [a.root.parent, other, c.root.parent])
  assert.deepEqual(a.root.parent.children, [a.root, b.root])
  let calls = 0
  const update = a.near.updateMatrixWorld
  a.near.updateMatrixWorld = function (force) {
    calls++
    update.call(this, force)
  }
  for (const q of ['low', 'high', 'mid', 'low', 'ultra', 'extreme', 'low']) {
    detail.update(camera, q)
    scene.updateMatrixWorld()
    assert.equal(a.root.parent.visible, q === 'low')
    const count = calls
    scene.updateMatrixWorld()
    assert.equal(calls, count)
    a.root.position.y += .1
    scene.updateMatrixWorld()
    assert.equal(a.near.matrixWorld.elements[13], a.root.position.y)
    const child = a.near.children[0].clone()
    child.position.x = 7
    a.near.clear()
    a.near.add(child)
    detail.changed(a.lod)
    detail.update(camera, q)
    scene.updateMatrixWorld()
    assert.equal(child.matrixWorld.elements[12], 7)
    assert.equal(child.matrixWorld.elements[13], a.root.position.y)
  }
})

test('骨架仍然更新，主畫面及陰影可以走到骨上的附件', () => {
  const prune = new Function(html.slice(html.indexOf('function skipBareBones('), html.indexOf('function prepModel(')) + 'return skipBareBones')()
  const torso = new T.Bone(), hand = new T.Bone(), leg = new T.Bone(), toe = new T.Bone()
  const item = new T.Mesh()
  torso.add(hand, leg)
  leg.add(toe)
  hand.add(item)
  prune(torso)
  const list = []
  torso.traverseVisible(o => list.push(o))
  assert.deepEqual(list, [torso, hand, item])
  leg.position.x = 7
  torso.updateMatrixWorld()
  assert.equal(toe.matrixWorld.elements[12], 7)
})

test('河岸逐段距離保留同距離先後、零長度線段與獨立回傳值', () => {
  const near = new Function(html.slice(html.indexOf('function segD('), html.indexOf('function inPoly(')) + 'return near')()
  const p = [[0,0],[0,0],[1,0],[1,1]]
  const first = near(p,0,0), out = {}
  assert.equal(near(p,.5,.5,out), out)
  assert.deepEqual(out, { d:.5, i:1, t:.5 })
  assert.deepEqual(near(p,2,2), { d:Math.SQRT2, i:2, t:1 })
  assert.deepEqual(first, { d:0, i:0, t:0 })
})
