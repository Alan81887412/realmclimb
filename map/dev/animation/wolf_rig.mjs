import { wolf } from './species.mjs'
import { wolfPads } from './contacts.mjs'
// 接管新建立、位於原點且尚未播放舊動作的四足模型。外層負責渲染比例與場景定位。
// map 的 prepModel 會先墊高內層；本播放器自行根據掌面定高，不能重複墊高。
export function wolfRig(THREE, root, clips, model = root, species = wolf) {
  if (model !== root) model.position.y = 0
  root.updateMatrixWorld(true)
  const skin = model.getObjectByProperty('isSkinnedMesh', true)
  const mixer = new THREE.AnimationMixer(model),
    actions = {}
  for (const [name, c] of Object.entries(clips)) {
    const a = mixer.clipAction(THREE.AnimationClip.parse(c))
    a.paused = true
    a.setLoop(THREE.LoopOnce, 1)
    a.clampWhenFinished = true
    actions[name] = a
  }
  const { feet, vertex, bottom, minY } = wolfPads(THREE, root, skin, species)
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
    species,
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
export { skinGap, terrainHeight, settle, brushBlocked } from './mob_surface.mjs'
