// 從每個耳尖頂點向同側相機發射平行射線，測試是否被上鬃三角形遮蔽。
export function ears(rig) {
  const { geometry: g, skeleton: s, bindMatrix } = rig.skin
  const { position, skinIndex, skinWeight } = g.attributes
  const V = THREE.Vector3,
    tips = [],
    mane = new Set(),
    faces = [],
    vertices = new Map()
  for (let i = 0; i < position.count; i++) {
    const p = new V().fromBufferAttribute(position, i).applyMatrix4(bindMatrix)
    const v = p.clone().applyMatrix4(rig.root.matrixWorld)
    const name = s.bones[skinIndex.array[4 * i]].name
    const tip = name === 'head_02' && v.y > 0.63 && Math.abs(v.x) > 0.1
    if (!tip && !(v.y > 0.45 && v.z > 0.42 && v.z < 0.96)) continue
    if (tip) tips.push(i)
    else mane.add(i)
    const weights = []
    for (let j = 4 * i; j < 4 * i + 4; j++) {
      const k = skinIndex.array[j]
      if (skinWeight.array[j])
        weights.push({ k, w: skinWeight.array[j], p: p.clone().applyMatrix4(s.boneInverses[k]) })
    }
    vertices.set(i, { weights, v, side: Math.sign(v.x) })
  }
  const idx = g.index.array
  for (let i = 0; i < idx.length; i += 3) {
    const tri = Array.from(idx.slice(i, i + 3))
    if (tri.every((n) => mane.has(n))) faces.push(tri.map((n) => vertices.get(n).v))
  }
  const ray = new THREE.Ray(),
    tmp = new V()
  return (r) => {
    for (const { v, weights } of vertices.values()) {
      v.setScalar(0)
      let sum = 0
      for (const { p, k, w } of weights) {
        v.addScaledVector(tmp.copy(p).applyMatrix4(r.skin.skeleton.bones[k].matrixWorld), w)
        sum += w
      }
      v.divideScalar(sum)
    }
    let hidden = 0
    for (const i of tips) {
      const { v, side } = vertices.get(i)
      ray.origin.copy(v)
      ray.direction.set(side, 0, 0).applyQuaternion(r.root.quaternion)
      if (faces.some(([a, b, c]) => ray.intersectTriangle(a, b, c, false, tmp))) hidden++
    }
    return { tips: tips.length, faces: faces.length, hidden }
  }
}
export async function audit(rig) {
  const test = ears(rig)
  const { pose } = await (await import('./compare.mjs')).compare(rig, true)
  return [0, 1].map((j) => {
    const stats = Array.from({ length: 139 }, (_, i) => test(pose(j, i / 139)))
    return {
      ...stats[0],
      peak: Math.max(...stats.map((s) => s.hidden)),
      frames: stats.filter((s) => s.hidden).length,
    }
  })
}
