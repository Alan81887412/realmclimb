import { contacts, padHeight } from '../../animation/contacts.mjs'
import { run, walk, fight } from './rig.mjs'
export async function verify(rig) {
  const { clips } = await (await fetch('/map/dev/out/wolf_support.json')).json()
  const solver = contacts(THREE, rig),
    results = []
  for (const name of [walk, fight, 'wolf_trot', run]) {
    const clip = clips[name],
      k = name === run ? 0.72 : 1
    solver.reset()
    const anchors = new Map()
    const checked = new Set()
    let gap = 0,
      above = 0,
      drift = 0,
      pitch = -90,
      toe = -90,
      count = 0
    for (let i = 0; i < 480; i++) {
      solver.restore()
      const phase = i / 240
      rig.sample(name, (phase % 1) * clip.duration)
      rig.root.position.set(0, padHeight(name, clip), phase * clip.speed * clip.duration * k)
      for (const s of solver.apply(clip, phase, k)) {
        gap = Math.max(gap, -s.gap)
        if (!s.locked) {
          anchors.delete(s)
          continue
        }
        checked.add(s)
        if (!anchors.has(s)) anchors.set(s, s.p.clone())
        const first = anchors.get(s)
        count++
        above = Math.max(above, s.gap)
        drift = Math.max(drift, Math.hypot(first.x - s.p.x, first.z - s.p.z))
        pitch = Math.max(pitch, s.pitch)
        toe = Math.max(toe, s.toePitch)
      }
    }
    const pass =
      checked.size === 4 &&
      count > 100 &&
      gap < 0.005 &&
      above < 0.01 &&
      drift < 0.02 &&
      pitch <= 8 &&
      toe <= 8
    results.push({ name, count, gap, above, drift, pitch, toe, pass })
  }
  return results
}
