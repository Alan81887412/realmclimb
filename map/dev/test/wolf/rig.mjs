// 攝影棚使用正式版 r128、原始蒙皮與遊戲體長。+Z 是前方。
const { Vector3: V, Quaternion: Q } = THREE
const read = async (path) => {
  const r = await fetch(path)
  if (!r.ok) throw Error(path)
  return r.json()
}
export const run = 'M_wolf_run_fight_forward',
  walk = 'M_wolf_walk_forward',
  fight = 'M_wolf_walk_fight_forward'
export async function wolf() {
  const [model, sources, combat] = await Promise.all([
    new THREE.GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/map/g/wolf.json'),
    read('/map/dev/assets_src/wolf_meshy/wolf_meshy.json'),
    read('/map/c/wolf_combat.json'),
  ])
  const root = model.scene,
    skin = root.getObjectByProperty('isSkinnedMesh', true)
  root.scale.setScalar(1.52)
  root.updateMatrixWorld(true)
  skin.frustumCulled = false
  skin.castShadow = true
  const mixer = new THREE.AnimationMixer(root),
    actions = {}
  for (const [name, c] of Object.entries({ ...sources, wolf_trot: combat.wolf_trot })) {
    const a = mixer.clipAction(THREE.AnimationClip.parse(c))
    a.paused = true
    a.setLoop(THREE.LoopOnce, 1)
    a.clampWhenFinished = true
    actions[name] = a
  }
  // 獨立測量蒙皮，r128 的 getX 等方法讀到的仍是原始整數。
  const { skinIndex, skinWeight, position } = skin.geometry.attributes
  const { bones, boneInverses } = skin.skeleton
  const feet = ['frontToeL', 'frontToeR', 'rearToeL', 'rearToeR'].map((name) => {
    const toe = root.getObjectByName(name),
      wrist = toe.parent,
      link = name.startsWith('rear') ? wrist.parent : wrist
    return { name, toe, wrist, link, knee: link.parent, hip: link.parent.parent, probes: [], low: Infinity }
  })
  const point = new V()
  function vertex(sample, out) {
    out.setScalar(0)
    for (const b of sample.weights) out.addScaledVector(point.copy(b.p).applyMatrix4(b.bone.matrixWorld), b.w)
    return out
  }
  for (let i = 0; i < position.count; i++) {
    const p = new V().fromBufferAttribute(position, i).applyMatrix4(skin.bindMatrix)
    const weights = []
    let sum = 0
    for (let j = 0; j < 4; j++) {
      const k = skinIndex.array[i * 4 + j],
        w = skinWeight.array[i * 4 + j]
      if (!w) continue
      sum += w
      weights.push({ bone: bones[k], p: p.clone().applyMatrix4(boneInverses[k]), w })
    }
    for (const b of weights) b.w /= sum
    const sample = { weights, i }
    const v = vertex(sample, new V())
    if (v.y > -0.52) continue
    const f = feet.find(
      (f) => f.name.endsWith(v.x > 0 ? 'L' : 'R') && f.name.startsWith(v.z > 0 ? 'front' : 'rear'),
    )
    f.low = Math.min(f.low, v.y)
    sample.bind = v
    f.probes.push(sample)
  }
  for (const f of feet) {
    f.probes = f.probes.filter((s) => s.bind.y < f.low + 0.045)
    if (!f.probes.length) throw Error(f.name)
    f.center = f.toe.getWorldPosition(new V()).z
  }
  const tmp = new V()
  function bottom(f) {
    let y = Infinity
    for (const s of f.probes) y = Math.min(y, vertex(s, tmp).y)
    return y
  }
  function minY() {
    return Math.min(...feet.map(bottom))
  }
  let prev, other
  function sample(name, time, next, t2, alpha = 0) {
    const a = actions[name],
      b = actions[next]
    if (prev && prev !== a && prev !== b) prev.stop()
    if (other && other !== a && other !== b) other.stop()
    a.play()
    a.time = time
    a.weight = 1 - alpha
    if (b) {
      b.play()
      b.time = t2
      b.weight = alpha
    }
    prev = a
    other = b
    mixer.update(0)
    root.updateMatrixWorld(true)
  }
  return {
    root,
    skin,
    feet,
    vertex,
    actions,
    sample,
    bottom,
    minY,
    duration: (name) => actions[name].getClip().duration,
  }
}
// 以雙節反解移動腕部，保留原始肘彎方向和末節的世界朝向。
function align(b, from, to) {
  const delta = new Q().setFromUnitVectors(from.normalize(), to.normalize())
  b.quaternion.copy(
    b.parent.getWorldQuaternion(new Q()).invert().multiply(delta).multiply(b.getWorldQuaternion(new Q())),
  )
  b.updateMatrixWorld(true)
}
export function stride(f, factor) {
  if (factor === 1) return
  const pos = (o) => o.getWorldPosition(new V())
  const a = pos(f.hip),
    b = pos(f.knee),
    c = pos(f.link),
    q = f.link.getWorldQuaternion(new Q())
  const l = a.distanceTo(b),
    m = b.distanceTo(c)
  const aim = c.clone()
  aim.z += (factor - 1) * (pos(f.toe).z - f.center)
  const dir = aim.sub(a),
    d = THREE.MathUtils.clamp(dir.length(), Math.abs(l - m) + 1e-5, l + m - 1e-5)
  dir.normalize()
  const pole = b.clone().sub(a)
  pole.addScaledVector(dir, -pole.dot(dir)).normalize()
  const x = (l * l - m * m + d * d) / (2 * d)
  const elbow = dir
    .clone()
    .multiplyScalar(x)
    .addScaledVector(pole, Math.sqrt(Math.max(0, l * l - x * x)))
  align(f.hip, b.sub(a), elbow.clone())
  align(f.knee, pos(f.link).sub(pos(f.knee)), dir.multiplyScalar(d).sub(elbow))
  f.link.quaternion.copy(f.knee.getWorldQuaternion(new Q()).invert().multiply(q))
  f.link.updateMatrixWorld(true)
}
