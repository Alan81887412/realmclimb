import * as T from './vendor/engine.mjs'
import { animal } from './animals.mjs'
import { hero } from './hero.mjs'
import { tick, dist, forecast } from './combat.mjs'
import { ground } from './world.mjs'
import { dt } from './motion.mjs'
const { sin, cos, PI, min, max } = Math
let audio
export function enableAudio() {
  if (!audio) audio = new AudioContext()
  if (audio.state === 'suspended') audio.resume()
}
export function sound(grade, audioContext = audio, t = audioContext?.currentTime) {
  const audio = audioContext
  if (!audio) return
  for (const freq of ['parry', 'perfect', 'block'].includes(grade) ? [780, 1190] : [134, 263, 876]) {
    const o = audio.createOscillator(),
      g = audio.createGain()
    o.type = freq < 400 ? 'triangle' : 'square'
    o.frequency.setValueAtTime(freq, t)
    o.frequency.exponentialRampToValueAtTime(freq * 0.24, t + 0.14)
    g.gain.setValueAtTime(freq < 400 ? 0.17 : 0.023, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.17)
    o.connect(g).connect(audio.destination)
    o.start()
    o.stop(t + 0.18)
  }
}
// 每個預警的地面網格依招式朝向與坡度逐點取樣。
function warning(scene, w) {
  const g = new T.BufferGeometry(),
    vertices = new T.BufferAttribute(new Float32Array(3 * 33 * 13), 3)
  const ids = []
  for (let i = 0; i < 32; i++)
    for (let j = 0; j < 12; j++) {
      const n = i * 13 + j
      ids.push(n, n + 13, n + 1, n + 1, n + 13, n + 14)
    }
  g.setIndex(ids)
  g.setAttribute('position', vertices)
  const mesh = new T.Mesh(
    g,
    new T.MeshBasicMaterial({ color: 0xff4824, transparent: true, depthWrite: false, side: T.DoubleSide }),
  )
  mesh.frustumCulled = false
  mesh.visible = false
  scene.add(mesh)
  return () => {
    mesh.visible = w.state === 'wind'
    if (!mesh.visible) return
    const s = forecast(w),
      line = w.M.shape === 'line',
      cone = w.M.shape === 'cone'
    mesh.material.opacity = 0.28 + (0.41 * w.t) / w.wind
    for (let i = 0; i <= 32; i++)
      for (let j = 0; j <= 12; j++) {
        const a = s.f + (line ? 0 : (i / 16 - 1) * (cone ? s.arc : PI))
        const r = ((line ? s.length : s.r) * j) / 12,
          offset = line ? s.width * (i / 32 - 0.5) : 0
        const x = s.x + r * sin(a) + offset * cos(a),
          y = s.y + r * cos(a) - offset * sin(a)
        vertices.setXYZ(i * 13 + j, x, ground(x, y) + 0.048, -y)
      }
    vertices.needsUpdate = true
  }
}
export async function company(scene, b, play = sound) {
  const p = b.p
  const [actor, ...animals] = await Promise.all([hero(), ...b.mobs.map(animal)])
  const warn = b.mobs.map((w) => warning(scene, w))
  for (const m of [actor, ...animals]) scene.add(m.root)
  const geo = new T.OctahedronGeometry(0.046),
    mat = new T.MeshBasicMaterial({ color: 0xffd66d })
  const sparks = new T.InstancedMesh(geo, mat, 60),
    matrix = new T.Matrix4()
  sparks.frustumCulled = false
  sparks.count = 0
  scene.add(sparks)
  const pieces = []
  let feedback = '',
    remaining = 0
  function pose(delta) {
    p.clearance = Infinity
    if (p.atk || p.charge) p.drawUntil = b.time + 4
    p.armed = !!(b.time < p.drawUntil || p.atk || p.guard || p.charge || p.lock || p.dodge || p.cwin)
    b.mobs.forEach((w, i) => {
      const d = dist(p, w)
      if (w.hp && d < 14) p.armed = true
      if (w.hp && d < 4) {
        const along = (w.x - p.x) * sin(p.facing) + (w.y - p.y) * cos(p.facing)
        if (along > 0.55 * d) p.clearance = min(p.clearance, d - w.r)
      }
      const m = animals[i]
      m.root.visible = d < 74 && (w.hp > 0 || w.t < 5)
      if (m.root.visible) m.pose(delta)
      warn[i]()
    })
    actor.pose(p, delta)
  }
  function update(input) {
    const changed = tick(b, input)
    remaining -= dt
    if (changed) pose(dt)
    for (const e of b.events) {
      const a = e.target
      feedback = e.text + (e.amount ? '  −' + e.amount : '')
      remaining = 0.68
      play(e.grade)
      const f = a === p ? p.facing : Math.atan2(p.x - a.x, p.y - a.y),
        r = a.r || 0.28
      for (let j = 0; j < 18; j++) {
        if (pieces.length >= 60) pieces.shift()
        pieces.push({ x: a.x + r * sin(f), y: a.h + 0.85, z: -a.y - r * cos(f), t: 0, a: j * 2.4 })
      }
    }
    b.events.length = 0
    sparks.count = pieces.length
    pieces.forEach((s, i) => {
      s.t += dt
      const d = s.t * (1.5 + (i % 4))
      matrix
        .makeScale(1, 2, 1)
        .setPosition(s.x + d * sin(s.a), s.y + (i % 6) * s.t - 10 * s.t * s.t, s.z + d * cos(s.a))
      sparks.setMatrixAt(i, matrix)
    })
    sparks.instanceMatrix.needsUpdate = true
    while (pieces.length && pieces[0].t > 0.32) pieces.shift()
  }
  pose(0)
  return {
    actor,
    animals,
    update,
    get message() {
      return remaining > 0 ? feedback : ''
    },
  }
}
