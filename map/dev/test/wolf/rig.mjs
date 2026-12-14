import { wolfPads } from '../../animation/contacts.mjs'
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
  const { feet, vertex, bottom, minY } = wolfPads(THREE, root, skin)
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
