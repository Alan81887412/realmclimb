// PC 遊戲錄製。保留遊戲的動作選擇、交叉淡化、碰撞、體力及角色繪製。
// 走小圈以免離開測試區。透過本機測試頁觸發同一個受擊和跳躍入口。
;async ([seconds, size]) => {
  const d = __dbg,
    { CB, keys, P, hero, heroRoot, renderer } = d,
    T = __mpHost.THREE
  const c = heroRoot.userData.cloak,
    body = heroRoot.getObjectByName('Mesh_0')
  const { bones, boneInverses } = body.skeleton
  const correction = c.mesh.geometry.attributes.mantle
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 12)
  scene.add(new T.HemisphereLight(0xffffff, 0xffffff))
  // 隔離繪製仍須經過主場景的掛鉤，避免直接呼叫求解器掩蓋光色模組覆寫。
  const hooks = d.scene.userData.pre
  if (hooks.filter(h => h === __cloak.render).length !== 1 || hooks.filter(h => h.name === 'sizeHook').length !== 1)
    throw Error('主場景繪製前掛鉤異常')
  scene.onBeforeRender = d.scene.onBeforeRender.bind(d.scene)
  const draw = window.flowDraw
  renderer.setSize(size, size, false)
  const inv = new T.Matrix4(),
    mat = new T.Matrix4(),
    target = new T.Vector3()
  const logs = [],
    n = bones.length * 16,
    stride = n + correction.array.length
  const chunk = new Float32Array(30 * stride)
  const act = Array.from(new Map(Object.entries(d.heroActs).map(([k, v]) => [v, k])), ([v, k]) => [k, v])
  const x = P.X,
    y = P.Y
  let angle = d.cam.yaw
  for (let i = 0; i < seconds * 30; i++) {
    const round = Math.floor(i / 900),
      t = i % 900,
      shift = round * 2
    keys.forward = !((t >= 380 && t < 440) || (t >= 770 && t < 810))
    keys.sprint = t < 53 + shift || (t >= 509 + shift && t < 582) || (t >= 670 && t < 718)
    keys.left = t >= 405 && t < 475
    keys.right = t >= 730 && t < 789
    const dx = x - P.X,
      dy = y - P.Y
    if (dx * dx + dy * dy > 16) angle = Math.atan2(dx, dy) + 1.05
    d.cam.yaw += Math.sin(angle - d.cam.yaw) * 0.22
    let event = ''
    if (
      t === 36 + shift ||
      (t >= 130 + shift && t <= 200 + shift && (t - 130 - shift) % 8 === 0) ||
      t === 300 + shift ||
      t === 693 + shift
    ) {
      event = 'attack'
      d.tryAttack()
    }
    if (t === 99 + shift) {
      event = 'dodge'
      d.tryDodge()
    }
    if (t === 306 + shift + round) {
      const a = CB.atk?.code
      event = 'hit/' + a + '/' + flowHit(1, { X: P.X + 1, Y: P.Y + 0.3 }, round % 2 === 0)
    }
    if (t === 492 + shift) {
      event = 'jump'
      flowJump()
    }
    d.frame(1, 1 / 30)
    const parent = hero.parent
    scene.add(hero)
    hero.updateMatrixWorld(true)
    body.getWorldPosition(target)
    target.y += 1
    camera.position.copy(target)
    camera.position.z += 4
    camera.lookAt(target)
    draw(scene, camera)
    parent.add(hero)
    const a = (i % 30) * stride
    inv.copy(body.matrixWorld).invert()
    for (let k = 0; k < bones.length; k++) {
      mat.multiplyMatrices(inv, bones[k].matrixWorld).multiply(boneInverses[k]).multiply(body.bindMatrix)
      mat.toArray(chunk, a + k * 16)
    }
    chunk.set(correction.array, a + n)
    const mix = []
    for (const [key, action] of act)
      if (action.isScheduled?.() && action.enabled && action.getEffectiveWeight() > 0.0001)
        mix.push([key, +action.getEffectiveWeight().toFixed(4)])
    logs.push([
      i,
      event,
      d.heroCur,
      CB.atk?.code,
      CB.dodge?.kind,
      !!CB.hurt,
      CB.blade.dir,
      P.onG,
      keys.sprint,
      P.X,
      P.Y,
      mix,
      correction.version,
    ])
    if (i % 30 === 29) {
      const response = await fetch('./flow-record', { method: 'POST', body: chunk })
      if (!response.ok) throw Error('錄製失敗')
    }
  }
  return logs
}
