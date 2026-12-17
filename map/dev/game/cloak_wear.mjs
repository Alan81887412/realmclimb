// 12-17 狼皮短肩披外觀（製作人 Meshy「Frostfang Mantle」）。
// 素材 m/cloak_wolf.glb：男、女各一個蒙皮 mesh，共用一張 1024 顏色＋法線貼圖。
//   製作：Meshy 低模減到 1 萬面重展 UV，從高模烤顏色與法線；在待機姿勢放到肩上（男 ×0.30、女 ×0.29），
//   從身體最近 8 個頂點複製權重（只取 Spine～Neck、肩、上臂），上臂權重上限 25%，
//   胸扣附近固定跟 Spine2（扣環不變形），權重在披肩網格上平滑 6 次，再反蒙皮回身體的綁定姿勢。
//   JOINTS_0 對的是 extras.bones[性別] 的骨名，載入時換成主角骨架的索引。
// 用法：const W = createCloakWear(THREE, url)；W.apply(root, sex, on) 每次外觀或穿脫改變時呼叫（重複呼叫無害）。
export const CLOAK_NODE = 'cloak_wolf'

export function bodyMesh(root) {
  let sk = null
  root?.traverse((o) => {
    if (!o.isSkinnedMesh || o.skeleton.bones.length < 50) return
    if (!sk || o.geometry.attributes.position.count > sk.geometry.attributes.position.count) sk = o
  })
  return sk
}

// 骨名 → 主角骨架索引；找不到的骨頭（理論上不會發生）退回 Spine2
export function remapJoints(names, bones) {
  const at = new Map(bones.map((b, i) => [b.name, i]))
  const spine = at.get('mixamorigSpine2') ?? 0
  return names.map((n) => at.get(n) ?? spine)
}

export function createCloakWear(THREE, url) {
  let gltf = null
  const load = () => gltf || (gltf = new Promise((ok, no) => new THREE.GLTFLoader().load(url, ok, null, no)).catch((e) => {
    console.log('cloak fail', e && e.message)
    gltf = null
    return null
  }))

  function remove(root) {
    const old = root?.userData.cloak
    if (!old) return
    old.mesh.parent?.remove(old.mesh)
    old.mesh.geometry.dispose()
    root.userData.cloak = null
  }

  async function wear(root, sex) {
    const g = await load()
    const want = root.userData.cloakWant
    if (!g || !want || want.sex !== sex || root.userData.cloak) return
    const sk = bodyMesh(root)
    const src = g.scene.getObjectByName(CLOAK_NODE + '_' + sex)
    if (!sk || !src) return
    const names = g.parser.json.extras?.bones?.[sex] || []
    const map = remapJoints(names, sk.skeleton.bones)
    const geo = src.geometry.clone()
    const J = geo.attributes.skinIndex
    const idx = new Uint16Array(J.count * 4)
    for (let i = 0; i < J.count; i++) for (let k = 0; k < 4; k++) idx[i * 4 + k] = map[J.array[i * 4 + k]] ?? 0
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4))
    const mesh = new THREE.SkinnedMesh(geo, src.material)
    mesh.name = CLOAK_NODE
    mesh.castShadow = true
    mesh.frustumCulled = false
    mesh.position.copy(sk.position)
    mesh.quaternion.copy(sk.quaternion)
    mesh.scale.copy(sk.scale)
    sk.parent.add(mesh)
    mesh.bind(sk.skeleton, sk.bindMatrix)
    root.userData.cloak = { mesh, sex }
  }

  return {
    load,
    // on：要不要穿；sex：'m' | 'f'。換性別（重建角色）會換新的 root，舊 root 跟著丟掉。
    apply(root, sex, on) {
      if (!root) return
      const cur = root.userData.cloak
      if (!on) {
        root.userData.cloakWant = null
        remove(root)
        return
      }
      if (cur && cur.sex === sex && cur.mesh.parent) return
      if (cur) remove(root)
      root.userData.cloakWant = { sex }
      wear(root, sex)
    },
    worn: (root) => !!root?.userData.cloak,
  }
}
