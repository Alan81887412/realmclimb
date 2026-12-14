import * as T from '../vendor/engine.mjs'
import { animal } from '../animals.mjs'
import { beast } from '../combat.mjs'
import { dt } from '../motion.mjs'
import { ground } from '../world.mjs'
export async function measure() {
  const results = []
  for (const type of ['wolf', 'boar']) {
    const w = beast(type, 350, 190),
      rig = await animal(w),
      v = new T.Vector3()
    const prev = new Map()
    let slip = 0,
      penetration = 0,
      air = 0,
      count = 0
    for (let i = 0; i < 600; i++) {
      w.y += w.D.speed * dt
      w.h = ground(w.x, w.y)
      rig.pose(dt)
      for (const l of rig.feet) {
        let gap = Infinity
        const last = prev.get(l)
        const samples = []
        for (const { i } of l.probes) {
          rig.skin.getVertexPosition(i, v).applyMatrix4(rig.skin.matrixWorld)
          gap = Math.min(gap, v.y - ground(v.x, -v.z))
          if (l.planted && last) {
            const before = last[samples.length]
            slip = Math.max(slip, Math.hypot(v.x - before.x, v.z - before.z))
          }
          samples.push(v.clone())
        }
        penetration = Math.max(penetration, -gap)
        if (!l.planted) {
          prev.delete(l)
          continue
        }
        air = Math.max(air, gap)
        if (last) count++
        prev.set(l, samples)
      }
    }
    results.push({ type, count, slip, penetration, air })
  }
  return results
}

// 在命中前後直接量世界座標，不以動作曲線的目標位置代替骨架。
export async function plant() {
  const { battle, tick } = await import('../combat.mjs')
  const { spawn } = await import('../motion.mjs')
  const { hero } = await import('../hero.mjs')
  const rig = await hero(),
    p = spawn(420, 210),
    b = battle(p, [])
  p.combo = 2
  p.window = 0.5
  let start,
    slip = 0,
    step = 0,
    separation = 0
  for (let i = 1; i <= 44; i++) {
    tick(b, i === 1 ? { key: 'light' } : {})
    rig.pose(p, dt)
    const [front, back] = rig.legs.map((l) => l.ankle.bone.getWorldPosition(new T.Vector3()))
    if (i === 21) start = front
    if (start) slip = Math.max(slip, Math.hypot(front.x - start.x, front.z - start.z))
    if (i === 27) {
      step = p.y - 210
      separation = back.z - front.z
    }
  }
  return { step, separation, slip }
}
