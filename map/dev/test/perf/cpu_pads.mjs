// 在儲存庫根目錄執行 node map/dev/test/perf/cpu_pads.mjs，使用與動物測試相同的 three r128。
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { load, make, read, T } from '../mob/model.mjs'
import { wolfRig, skinGap } from '../../animation/wolf_rig.mjs'

// 基準的全身高度模組無其他依賴。掌墊按原來的 Vector3 步驟獨立重算。
const source = execFileSync('git', ['show', 'd37a55c:map/dev/animation/mob_surface.mjs'])
const { skinGap: oldGap } = await import('data:text/javascript;base64,' + source.toString('base64'))
const expected = new T.Vector3(), actual = new T.Vector3(), tmp = new T.Vector3()
const slope = (x, z) => 0.23 * x - 0.17 * z
for (const sp of ['wolf', 'boar', 'lynx']) {
  let rig
  if (sp === 'wolf') {
    const { root, model } = await load(sp)
    root.scale.setScalar(1.52)
    rig = wolfRig(T, root, read('c/wolf_meshy'), model)
  } else rig = (await make(sp)).rig
  const before = oldGap(T, rig.skin), after = skinGap(T, rig.skin)
  let points = 0, frames = 0
  for (const name of Object.keys(rig.actions)) {
    for (let i = 0; i < 5; i++) {
      rig.root.rotation.y = 1.37 * i
      rig.root.position.set(45 * i - 57, 13, 79 - i)
      rig.sample(name, rig.duration(name) * i / 4)
      assert.equal(after(slope), before(slope), name)
      frames++
      for (const foot of rig.feet) {
        for (const probe of foot.probes) {
          expected.setScalar(0)
          for (const b of probe.weights) {
            expected.addScaledVector(tmp.copy(b.p).applyMatrix4(b.bone.matrixWorld), b.w)
          }
          assert.ok(expected.equals(rig.vertex(probe, actual)), name)
          points++
        }
      }
    }
  }
  assert.ok(frames && points)
  console.log(sp, frames, points)
}
