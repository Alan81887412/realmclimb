// 只需底模 JSON 的節點資料，不載入貼圖或網格。靜止姿勢不能從正在播放的角色反推。
function rest(THREE, gltf) {
  const bones = new Map()
  function visit(index, parent) {
    const node = gltf.nodes[index]
    const name = node.name.replaceAll(':', '')
    const world = new THREE.Quaternion()
    if (node.rotation) world.fromArray(node.rotation)
    if (parent) world.premultiply(parent.world)
    const bone = { world: world.normalize(), parent: parent?.name, name, position: node.translation }
    bones.set(name, bone)
    for (const child of node.children || []) visit(child, bone)
  }
  for (const index of gltf.scenes[gltf.scene].nodes) visit(index)
  return bones
}

// 載入時建立一次。每次解析原始 Meshy JSON 都產生獨立軌道，不改共用素材。
export function femaleMeshyParser(THREE, baseM, baseF) {
  const male = rest(THREE, baseM), female = rest(THREE, baseF)
  const scale = female.get('mixamorigHips').position[1] / 0.4316
  if (!(scale > 0 && Number.isFinite(scale))) throw Error('女性靜止髖高無效')
  const delta = new Map()
  const q = new THREE.Quaternion()
  // 直接計算男骨到女骨的世界靜止旋轉差，包含舊 RTC 表未收錄的右手指骨。
  for (const [name, bone] of female) {
    const source = male.get(name)
    if (!source || source.parent !== bone.parent) continue
    delta.set(name, source.world.clone().invert().multiply(bone.world))
  }
  const left = new THREE.Quaternion()
  return function parse(json) {
    const clip = THREE.AnimationClip.parse(json)
    for (const track of clip.tracks) {
      const v = track.values
      if (track.name === 'mixamorigHips.position') {
        for (let i = 0; i < v.length; i++) v[i] *= scale
        continue
      }
      const { nodeName, propertyName } = THREE.PropertyBinding.parseTrackName(track.name)
      const parent = delta.get(female.get(nodeName)?.parent), bone = delta.get(nodeName)
      if (propertyName !== 'quaternion' || !parent || !bone) {
        throw Error(`${clip.name} 無法轉換軌道 ${track.name}`)
      }
      // 父骨校正的反旋轉 × 男性局部旋轉 × 本骨校正，抵消上層已套用的旋轉差。
      left.copy(parent).invert()
      for (let i = 0; i < v.length; i += 4) {
        q.fromArray(v, i).premultiply(left).multiply(bone).normalize().toArray(v, i)
      }
    }
    return clip
  }
}
