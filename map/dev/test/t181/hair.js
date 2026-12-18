// 同性別與姿勢重用披肩解，逐幀核對骨矩陣。髮絲採固定分層取樣。
const cache = [],
  result = [],
  clothSurface = surface(cloth, F.ps)
const source = body.geometry.attributes.position.array.slice()
const tmp = v(),
  delta = v(),
  aux = v(),
  q = v()
function strands(h) {
  if (!h) return () => 0
  const a = h.geometry.attributes,
    idx = Array.from({ length: 192 }, (_, j) => Math.floor(((j + 0.5) * a.position.count) / 192)),
    xyz = new Float32Array(idx.length * 3)
  return () => {
    if (h.userData.f1) F1.skinCPU(C, h, idx, xyz)
    let n = 0
    for (let j = 0; j < idx.length; j++) {
      const i = idx[j]
      if (h.userData.f1) q.fromArray(xyz, j * 3)
      else {
        const u = h.userData.sway.u,
          k = a.swayW.getX(i)
        q.fromBufferAttribute(a.position, i)
        if (k > 0) {
          q.applyMatrix4(u.uB.value)
          delta.copy(q).sub(u.uPiv.value)
          q.addScaledVector(tmp.copy(delta).applyMatrix3(u.uRot.value).sub(delta).add(u.uOff.value), k)
          for (let z = 0; z < 3; z++) {
            const center = u.uCa.value[z],
              r = center.w
            if (r <= 0) continue
            aux.subVectors(u.uCb.value[z], center)
            tmp.subVectors(q, center)
            tmp.addScaledVector(aux, -T.MathUtils.clamp(tmp.dot(aux) / aux.lengthSq(), 0, 1))
            const l = tmp.length()
            if (l < r && l > 1e-5) q.addScaledVector(tmp, (r / l - 1) * Math.min(1, 4 * k))
          }
          q.applyMatrix4(u.uBi.value)
        }
        q.applyMatrix4(h.matrixWorld)
      }
      if (Math.abs(clothSurface.near(q, 0.002)) < 2) n++
    }
    return n
  }
}
const hips = bone('Spine'),
  rest = hips.quaternion.clone(),
  legs = ['LeftUpLeg', 'LeftLeg', 'RightUpLeg', 'RightLeg'].map(bone),
  orig = legs.map((b) => b.quaternion.clone())
for (let i = 0; i < window.HAIRS[sex].length; i++) {
  heroMix.stopAllAction()
  hips.quaternion.copy(rest)
  legs.forEach((b, k) => b.quaternion.copy(orig[k]))
  CCH.api.S.hair = i
  await CCH.api.setHair(C)
  put()
  if (C.hairId !== window.HAIRS[sex][i][0]) throw Error('換髮失敗 ' + i)
  const sample = strands(C.hairObj)
  let frame = 0,
    near = 0,
    max = 0,
    where,
    diff = 0,
    hash = 0,
    changed = 0
  source.forEach((x, k) => {
    if (x !== body.geometry.attributes.position.array[k]) changed++
  })
  for (const a of [...clips, null]) {
    const name = a?.getClip().name || 'sit-proxy',
      duration = a?.getClip().duration || 1
    heroMix.stopAllAction()
    if (a) {
      a.reset().setLoop(T.LoopOnce, 1).play()
      a.clampWhenFinished = true
    } else {
      for (const s of ['Left', 'Right']) {
        bone(s + 'UpLeg').rotation.x -= 1.35
        bone(s + 'Leg').rotation.x += 1.4
      }
      bone('Spine').rotation.x += 0.24
    }
    for (let j = 0; j <= Math.ceil(duration * 30); j++, frame++) {
      if (a) {
        a.time = Math.min(j / 30, duration)
        heroMix.update(0)
      }
      root.updateWorldMatrix(true, true)
      CCH.tick(1 / 30)
      root.updateMatrixWorld(true)
      body.skeleton.update()
      const bones = body.skeleton.boneMatrices,
        last = cache[frame]
      let same = !!last
      if (last)
        for (let k = 0; k < bones.length; k++)
          if (bones[k] !== last.bones[k]) {
            same = false
            diff++
            break
          }
      if (!same || changed) {
        state.fit()
        F.calc()
        if (!last) {
          const points = new Float32Array(F.ps.length * 3)
          F.ps.forEach((p, k) => p.toArray(points, 3 * k))
          cache.push({ bones: bones.slice(), points })
        }
      } else for (let k = 0; k < F.ps.length; k++) F.ps[k].fromArray(last.points, 3 * k)
      for (const p of F.ps)
        hash =
          (Math.imul(hash, 31) +
            Math.round(p.x * 1e5) +
            Math.round(p.y * 1e5) * 7 +
            Math.round(p.z * 1e5) * 11) |
          0
      if (!C.hairObj) continue
      clothSurface.fit()
      const n = sample()
      if (n) near++
      if (n > max) {
        max = n
        where = [name, j]
      }
    }
  }
  result.push([QN, sex, C.hairId, frame, diff, changed, hash, near, max, where])
  console.log('進度', JSON.stringify(result.at(-1)))
}
return result
