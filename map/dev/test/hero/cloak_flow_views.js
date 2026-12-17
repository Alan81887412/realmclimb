// 把實際送入蒙皮的相對骨矩陣轉回相同姿勢，關掉動作時鐘。
// 比較遮蔽時只切換身體的內收向量，其他資料和鏡頭完全不動。
;([matrices, delta, close, mask]) => {
  const d = __dbg,
    T = __mpHost.THREE,
    root = d.heroRoot,
    body = root.getObjectByName('Mesh_0')
  const { bones, boneInverses } = body.skeleton
  const c = root.userData.cloak
  const inset = body.geometry.attributes.mantleInset
  const restore = inset.array
  if (!mask) {
    inset.array = new Int16Array(restore.length)
    inset.needsUpdate = true
  }
  d.CB.sword.visible = false
  d.hero.updateMatrixWorld(true)
  const inv = body.bindMatrix.clone().invert()
  const world = bones.map((b, i) =>
    body.matrixWorld
      .clone()
      .multiply(new T.Matrix4().fromArray(matrices, 16 * i))
      .multiply(inv)
      .multiply(boneInverses[i].clone().invert()),
  )
  for (let i = 0; i < bones.length; i++) {
    const b = bones[i],
      j = bones.indexOf(b.parent)
    b.matrixAutoUpdate = false
    b.matrix
      .copy(j < 0 ? b.parent.matrixWorld : world[j])
      .invert()
      .multiply(world[i])
  }
  const attr = c.mesh.geometry.attributes.mantle
  attr.array.set(delta)
  attr.needsUpdate = true
  const fit = c.fit
  c.fit = null
  try {
    d.hero.updateMatrixWorld(true)
    for (let i = 0; i < bones.length; i++)
      if (bones[i].matrixWorld.elements.some((v, k) => Math.abs(v - world[i].elements[k]) > 1e-5))
        throw Error('骨架還原不符')
    // 揮砍時胸口會轉到側邊，依胸椎朝向對齊正面。
    const k = 16 * bones.findIndex(b => b.name === 'mixamorigSpine2')
    return cloakQA.views(close ? 0.43 : 0.61, Math.atan2(matrices[k + 8], matrices[k + 10]))
  } finally {
    c.fit = fit
    inset.array = restore
    inset.needsUpdate = true
  }
}
