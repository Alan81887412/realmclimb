buildTextures()
buildTerrain()
await loadCreatures()
const out = [],
  list = MOBS.slice(),
  T = THREE
const studio = new T.Scene()
studio.background = new T.Color(0x8a9497)
studio.add(new T.HemisphereLight(0xfffaff, 0xc1d9ff, 1.05))
const key = new T.DirectionalLight(0xffefd9, 1.12)
key.position.set(4, 6, -3)
studio.add(key)
renderer.shadowMap.enabled = false
renderer.setSize(580, 414)
camera.aspect = 580 / 414
camera.fov = 34
camera.near = 0.02
camera.updateProjectionMatrix()
window.RC_MODAL = false
for (const sp of ['wolf', 'boar', 'deer', 'lynx', 'croc']) {
  const m = list.find((x) => x.sp === sp)
  if (!m.look) throw Error('無頭骨 ' + sp)
  MOBS.splice(0, MOBS.length, m)
  studio.add(m.g)
  Object.assign(m, { hide: false, st: 'idle', t: 0.8, restFor: 0, head: 0, v1: 0 })
  if (m.cb) Object.assign(m.cb, { agg: false, st: 'roam', returning: false, introT: 0 })
  P.X = m.X + 33
  P.Y = m.Y
  P.y = gridH(P.X, P.Y)
  let target, dist
  for (let i = 0; i < 23; i++) {
    stepMobs(1 / 30)
    if (i !== 0 && i !== 11 && i !== 21) continue
    if (!m.look.active) throw Error(sp + ' 未進入休息 ' + m.st + ' ' + m.cb?.st)
    if (!target) {
      studio.updateMatrixWorld(true)
      const box = new T.Box3(),
        v = new T.Vector3()
      m.g.traverse((o) => {
        if (!o.isSkinnedMesh) return
        const mats = o.skeleton.bones.map((b, k) =>
          new T.Matrix4().multiplyMatrices(b.matrixWorld, o.skeleton.boneInverses[k]).multiply(o.bindMatrix),
        )
        const a = o.geometry.attributes,
          q = new T.Vector3(),
          u = new T.Vector3()
        for (let k = 0; k < a.position.count; k++) {
          v.set(0, 0, 0)
          q.fromBufferAttribute(a.position, k)
          let sum = 0
          for (let j = 4 * k; j < 4 * k + 4; j++) {
            const w = a.skinWeight.array[j]
            if (w) v.addScaledVector(u.copy(q).applyMatrix4(mats[a.skinIndex.array[j]]), w)
            sum += w
          }
          if (sum) box.expandByPoint(v.divideScalar(sum))
        }
      })
      target = box.getCenter(v)
      const dim = box.getSize(new T.Vector3())
      dist = Math.max(dim.y * 1.48, dim.z * 1.17, dim.x * 1.45)
      if (!(dist > 0 && dist < 12)) throw Error(sp + ' ' + dist)
    }
    camera.position.copy(target).add(new T.Vector3(1.02, 0.34, -0.85).multiplyScalar(dist))
    camera.lookAt(target)
    renderer.render(studio, camera)
    out.push([
      sp,
      i,
      (m.look.base.angleTo(m.look.head.quaternion) * 180) / Math.PI,
      renderer.domElement.toDataURL('image/jpeg', 0.93),
    ])
  }
  studio.remove(m.g)
}
return out
