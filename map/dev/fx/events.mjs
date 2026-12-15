// 無需瀏覽器，使用 three@0.128.0 的幾何資料驗證斜面、停頓與粒子池上限。
import T from 'three'
import { createFX, combatPresets } from '../render/fx.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const defs = combatPresets(JSON.parse(fs.readFileSync(new URL('./presets.json', import.meta.url))), {
  dash: { col: 0x8fd08a }, pierce: { col: 0xd9a45f }, kick: { col: 0xc9b072 }, flurry: { col: 0xe88a6a },
})
const scene = new T.Scene(),
  ground = (x, z) => x * 0.24 - z * 0.08
const fx = createFX(T, scene, defs, { height: ground })
const root = new T.Vector3(30, ground(30, 12), 12),
  sword = new T.Group()
sword.userData = { tipY: 1.1, baseY: 0.06 }
const [spark, solid, surface] = fx.group.children
let peak = 0
for (const fps of [30, 60, 120])
  for (const low of [true, false])
    for (const id of Object.keys(defs)) {
      fx.quality(low)
      fx.start(id, 0.6, 0.34, 3, 'f', 23)
      fx.charge(0.85)
      const dt = 1 / fps
      for (let i = 1; i <= fps * 2; ++i) {
        const t = i / fps
        sword.position.copy(root)
        sword.rotation.x = t * 12
        sword.updateMatrixWorld()
        // 同格十二個目標，涵蓋四種等級與格擋，故意超出池容量。
        const basic = id === 'light' || id === 'heavy'
        if (i === Math.ceil(0.34 * fps)) for (let j = 0; j < 12; ++j) {
          if (basic) fx.feedback('hit', root, j % 4)
          else fx.hit(null, root, j % 4, j % 3 === 0)
        }
        fx.update(dt, t, t, root, 1.1, sword, Math.min(4, Math.floor((t - 0.34) / 0.14) + 1))
        const sprites =
          (spark.visible ? spark.geometry.instanceCount : 0) +
          (solid.visible ? solid.geometry.instanceCount : 0)
        assert(sprites <= 256)
        if (basic) assert(!solid.visible && fx.group.children.filter(m => m.visible).length <= 2)
        if (surface.visible) {
          const count = surface.geometry.drawRange.count
          peak = Math.max(count, peak)
          const arr = surface.geometry.attributes.position.array
          assert(count * 3 <= arr.length && arr.subarray(0, count * 3).every(Number.isFinite))
          if (id === 'quake')
            for (let j = 0; j < count * 3; j += 3) {
              const h = arr[j + 1] - ground(arr[j], arr[j + 2])
              assert(h > 0.021 && h < 0.048)
            }
          const ver = surface.geometry.attributes.position.version
          fx.stop(true)
          fx.update(dt, t, t, root, 1.1, sword, Math.min(4, Math.floor((t - 0.34) / 0.14) + 1))
          assert.equal(ver, surface.geometry.attributes.position.version)
          fx.stop(false)
        }
      }
      assert(fx.group.children.every((m) => !m.visible))
    }
// 沒有出招也能顯示格擋和倒地，接下一刀保留粒子；切換場景則全部清空。
for (const low of [true, false]) {
  fx.quality(low)
  let previous = 0
  for (const grade of [1, 2, 3]) {
    fx.reset()
    fx.feedback('hit', root, grade)
    fx.update(1 / 60, 0, 0, root, 0, null)
    assert(spark.visible && spark.geometry.instanceCount > previous)
    previous = spark.geometry.instanceCount
  }
  fx.reset()
  fx.start('flurry', 0.68, 0.1)
  fx.update(0.1, 0.1, 0.1, root, 0, null, 1)
  assert(surface.visible)
  fx.cancel()
  fx.update(0.19, 0.1, 0.1, root, 0, null, 1)
  assert(!surface.visible)
  fx.reset()
  fx.feedback('block', root)
  fx.update(1 / 60, 0, 0, root, 0, null)
  const tint = spark.geometry.attributes.tint.array
  assert(tint[2] > tint[0])
  fx.feedback('parry', root)
  fx.feedback('hurt', root, 1, root)
  for (let i = 0; i < 3; i++) fx.feedback('fall', root)
  fx.start('light', 0.44, 0.22)
  fx.update(1 / 60, 0, 0, root, 0, null)
  assert(spark.visible && solid.visible)
  fx.cancel()
  for (let i = 0; i < 60; i++) fx.update(1 / 60, 0, 0, root, 0, null)
  assert(!fx.active && fx.group.children.every(m => !m.visible))
}
// B 組可和 A 組、其他飛行物以及兩種持續增益同時存在。
const spell = fx.magic
const shot = { kind:'blade', S:{speed:26}, x:630, y:538, h:root.y+1, vx:0, vy:1, t:0, fxDist:0 }
for (const low of [false, true]) {
  fx.reset()
  fx.quality(low)
  spell.buffs(1,1)
  spell.cast('wall', root.x, root.y, root.z, 10)
  spell.cast('warcry', root.x, root.y, root.z, 10)
  spell.cast('heal', root.x, root.y, root.z, 8)
  spell.cast('fire', root.x, root.y, root.z, 3.2)
  spell.blink(root.x, root.y, root.z, root.x+4, root.y, root.z)
  for (const kind of ['blade','fire','missile','missile','missile']) {
    shot.kind=kind
    shot.fxDist=0
    spell.fly(shot,1/30)
    spell.impact(kind,root,2,false)
  }
  fx.start('judge', 1, 0.45)
  for (let i=1;i<=120;i++) {
    if (i===31) spell.buffs(0,0)
    fx.update(1/60,i/60,i/60,root,0,null)
    if (i===1) assert(surface.visible && spark.visible)
    if (!surface.visible) continue
    const g=surface.geometry, n=g.drawRange.count
    assert(n%3===0 && n<g.attributes.position.count)
    assert(g.attributes.position.array.subarray(0,n*3).every(Number.isFinite))
    peak=Math.max(peak,n)
  }
  assert(!fx.active && fx.group.children.every(m=>!m.visible))
  spell.buffs(1,0)
  fx.update(1/60,0,0,root,0,null)
  assert(surface.visible)
  spell.buffs(0,0)
  assert(fx.active)
  fx.update(1/60,0,0,root,0,null)
  assert(!surface.visible && !fx.active)
}
fx.dispose()
assert.equal(scene.children.length, 0)
console.log('通過，three.js 版本', T.REVISION, '曲面頂點峰值', peak)
