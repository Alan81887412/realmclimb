import { movement } from './move.mjs'
import { wolf, run } from './rig.mjs'
import { elbow } from './compare.mjs'
import { ears } from './ears.mjs'
export async function chase(rig) {
  const draw = await movement(rig, true, null, 252)
  for (let i = 0; i < 252; i++) draw(i)
  return (i) => draw(i + 252)
}
export async function inspect(rig) {
  const ref = await wolf(),
    test = ears(rig)
  const sections = ['普通', '加速', '遠距'].map((name) => ({
    name,
    frames: 0,
    error: 0,
    glide: 0,
    lockedGlide: 0,
    hidden: 0,
    drift: 0,
  }))
  const frame = await movement(rig, false, (t, player, states) => {
    if (t < 4.4 || t > 7.56) return
    if (player.name !== run) throw Error(player.name)
    const row = sections[t < 5.6 ? 0 : t < 6.1 ? 1 : 2]
    row.frames++
    row.hidden = Math.max(row.hidden, test(rig).hidden)
    ref.sample(run, player.phase * ref.duration(run))
    for (let j = 0; j < 2; j++) {
      const f = states[j]
      row.error = Math.max(row.error, Math.abs(elbow(f.f) - elbow(ref.feet[j])))
      row.glide = Math.max(row.glide, f.glide)
      if (f.locked) {
        row.lockedGlide = Math.max(row.lockedGlide, f.glide)
        row.drift = Math.max(row.drift, f.drift)
      }
    }
  })
  for (let i = 0; i < 600; i++) frame(i)
  if (!sections.every((s) => s.frames && s.error < 0.01 && s.glide < 0.105 && s.drift < 0.02 && !s.hidden))
    throw Error(JSON.stringify(sections))
  return sections
}
