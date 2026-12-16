// 沿用 posture.js 的正式角色、混合器及手動時鐘，固定攝影棚的光源與相機。
function portrait(mode) {
  if (mode === 'walk' || mode === 'run') {
    d.teleport(558, 238)
    P.head = cam.yaw = 0
    keys.forward = true
    keys.sprint = mode === 'run'
    tick(35)
    if (!d.heroActs[mode === 'walk' ? 'MH_WALK' : 'MH_RUN'].isRunning()) throw Error(mode)
  }
  const scene = new THREE.Scene(),
    camera = new THREE.OrthographicCamera(-1.05, 1.05, 1.05, -1.05, 0.01, 10)
  const parent = hero.parent
  scene.add(hero)
  scene.background = new THREE.Color(0x536379)
  const sun = new THREE.DirectionalLight(0xfff4df, 1.3)
  sun.position.set(-3, 5, 4)
  scene.add(sun, new THREE.HemisphereLight(0xfffaff, 0xd1d9ff, 1.05))
  const center = hero.position.clone()
  center.y += 0.94
  camera.position
    .copy(center)
    .add((mode === 'side' ? new V(-4, 0, 0) : new V(0, 0, -4)).applyQuaternion(hero.quaternion))
  camera.lookAt(center)
  draw(scene, camera)
  parent.add(hero)
  return d.renderer.domElement.toDataURL('image/jpeg', 0.95).split(',')[1]
}
function fingertips() {
  const low = [Infinity, Infinity]
  for (let i = 0; i < position.count; i++) {
    let k = i * 4
    for (let j = k + 1; j < i * 4 + 4; j++) if (skinWeight.array[j] > skinWeight.array[k]) k = j
    const name = bones[skinIndex.array[k]].name
    if (!name.includes('Hand')) continue
    const side = +name.includes('Right')
    low[side] = Math.min(low[side], (pos(i).y - hero.position.y) * 100)
  }
  return low
}
// 動作每週期 120 個樣本，走跑比較相隔半週的同相位手腕。畫面取完才單獨取樣片段。
// 每列依序是左平均、右平均、平均絕對差、最大絕對差（cm）。
function arms(name) {
  const clip = d.heroActs[name].getClip(),
    N = 120
  const tracks = clip.tracks.map((t) => [
    heroRoot.getObjectByName(t.name.split('.')[0]),
    t.name.split('.')[1],
    t.createInterpolant(),
  ])
  const samples = []
  for (let i = 0; i < N; i++) {
    for (const [b, k, it] of tracks) b[k].fromArray(it.evaluate((clip.duration * i) / N))
    hero.updateMatrixWorld(true)
    const at = (n) => bone(n).getWorldPosition(new V())
    const center = at('Spine2')
    samples.push(
      ['Left', 'Right'].map((side) => {
        const a = at(side + 'Arm'),
          e = at(side + 'ForeArm'),
          w = at(side + 'Hand')
        return [
          a.distanceTo(e) + e.distanceTo(w),
          a.distanceTo(w),
          w.y - hero.position.y,
          Math.hypot(w.x - center.x, w.z - center.z),
          w.y - center.y,
        ]
      }),
    )
  }
  const diff = samples.map(([l], i) =>
    l.map((v, j) => 100 * (v - samples[(i + (name === 'MH_IDLE0' ? 0 : N / 2)) % N][1][j])),
  )
  const stats = samples[0][0].map((_, j) =>
    [
      ...[0, 1].map((k) => samples.reduce((s, x) => s + (100 * x[k][j]) / N, 0)),
      diff.reduce((s, x) => s + Math.abs(x[j]) / N, 0),
      Math.max(...diff.map((x) => Math.abs(x[j]))),
    ].map((x) => +x.toFixed(3)),
  )
  return { chain: stats[0], reach: stats[1], height: stats[2], radius: stats[3], relative: stats[4] }
}

// SW1 在外層掛點下另繞 Y 轉了 90 度，Z 是劍寬。用貼背後的掛點檢查實際主角。
function checkCrown() {
  const c = d.CCH.api.C,
    h = c.hairObj
  const idx = Uint32Array.from({ length: h.geometry.attributes.position.count }, (_, i) => i)
  const xyz = new Float32Array(idx.length * 3)
  const inv = new THREE.Matrix4(),
    v = new V()
  for (const mode of ['idle', 'walk', 'run']) {
    d.teleport(558, 238)
    P.head = cam.yaw = 0
    keys.forward = mode !== 'idle'
    keys.sprint = mode === 'run'
    tick(25)
    for (let frame = 0; frame < 20; frame++) {
      tick(2)
      F1.skinCPU(c, h, idx, xyz)
      inv.copy(CB.sword.matrixWorld).invert()
      for (let i = 0; i < idx.length; i++) {
        v.fromArray(xyz, 3 * i).applyMatrix4(inv)
        if (v.y < -0.18 || v.y > 0.76 || Math.abs(v.x) >= 0.021) continue
        if (Math.abs(v.z) < (Math.abs(v.y - 0.14) < 0.04 ? 0.115 : 0.037))
          throw Error([mode, frame, i, v.x, v.y, v.z])
      }
    }
  }
}
