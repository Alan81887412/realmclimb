// 無需瀏覽器，使用 three@0.128.0 的幾何資料驗證斜面、停頓與粒子池上限。
import T from 'three'
import { createFX } from '../render/fx.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const defs = JSON.parse(fs.readFileSync(new URL('./presets.json', import.meta.url)))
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
        if (i === Math.ceil(0.34 * fps)) for (let j = 0; j < 12; ++j) fx.hit(null, root, j % 4, j % 3 === 0)
        fx.update(dt, t, t, root, 1.1, sword)
        const sprites =
          (spark.visible ? spark.geometry.instanceCount : 0) +
          (solid.visible ? solid.geometry.instanceCount : 0)
        assert(sprites <= 256)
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
          fx.update(dt, t, t, root, 1.1, sword)
          assert.equal(ver, surface.geometry.attributes.position.version)
          fx.stop(false)
        }
      }
      assert(fx.group.children.every((m) => !m.visible))
    }
fx.dispose()
assert.equal(scene.children.length, 0)
console.log('通過，three.js 版本', T.REVISION, '曲面頂點峰值', peak)
