// 只在 Playwright 本機分頁執行。用遊戲動作推進，三個視角之間不推進時間。
async ([sex, hair, shoulder, node]) => {
  const d = window.__dbg, T = window.__mpHost.THREE, inv = window.__inv.INV
  const { CB, renderer } = d, { MN, VEINV } = window.__mine
  const check = (ok, msg) => { if (!ok) throw Error(msg) }
  const draw = renderer.render.bind(renderer)
  renderer.render = () => {}
  const tick = (n = 1) => d.frame(n, 1 / 30)
  function until(test, label) {
    for (let i = 0; i < 420; i++) {
      if (test()) return
      tick()
    }
    throw Error(label + ' 未到達，動作 ' + d.heroCur + '，劍進度 ' + CB.blade.p)
  }
  async function loaded(test, label) {
    const start = performance.now()
    while (!test()) {
      check(performance.now() - start < 60000, label + ' 載入失敗')
      await new Promise(resolve => setTimeout(resolve, 100))
    }
  }
  await loaded(() => {
    const { C, S } = d.CCH.api
    return C.hairId === hair && C.hairObj &&
      S.sex === sex && S.shoulder === shoulder && C.root === d.heroRoot
  }, '角色或髮型')
  d.teleport(560, 240)
  tick(40)
  inv.gain(500, [['pelt_wolf', 4], ['pelt_deer', 2], ['pickaxe', 1]])
  check(inv.buySword('steel') && inv.buySword('copper') && inv.makeCloak('cloak_wolf'), '備裝失敗')
  tick(10)
  function cloakVisible() {
    const obj = d.hero.getObjectByName(node)
    for (let o = obj; o; o = o.parent) if (!o.visible) return false
    let found = false
    obj?.traverseVisible(o => { if (o.isMesh && o.geometry.attributes.position?.count) found = true })
    return found
  }
  if (node) await loaded(cloakVisible, node)
  const scene = new T.Scene(), camera = new T.OrthographicCamera(-.72, .72, .72, -.72, .01, 12)
  if (node) scene.onBeforeRender = window.__cloak.render
  scene.background = new T.Color(0x738393)
  scene.add(new T.HemisphereLight(0xffffff, 0xdad6cc, 1.05))
  const light = new T.DirectionalLight(0xfff5e8, .95)
  scene.add(light)
  renderer.setPixelRatio(1)
  renderer.setSize(innerWidth, innerWidth, false)
  renderer.shadowMap.enabled = false
  function views(half = .72, yaw = 0) {
    camera.left = camera.bottom = -half
    camera.right = camera.top = half
    camera.updateProjectionMatrix()
    const { hero } = d, parent = hero.parent, images = {}
    scene.add(hero)
    try {
      hero.updateMatrixWorld(true)
      const center = hero.getObjectByName('mixamorigSpine2').getWorldPosition(new T.Vector3())
      center.y += .06
      for (const [name, angle] of [['front', 0], ['side', -Math.PI / 2], ['back', Math.PI]]) {
        const a = hero.rotation.y + yaw + angle
        camera.position.set(Math.sin(a), .04, Math.cos(a)).multiplyScalar(3).add(center)
        camera.lookAt(center)
        light.position.copy(camera.position).sub(center)
        light.position.y += 2
        light.position.x += 1
        draw(scene, camera)
        images[name] = renderer.domElement.toDataURL('image/jpeg', .94)
      }
    } finally { parent.add(hero) }
    return images
  }
  const stowed = () => !CB.atk && CB.blade.p === 0 && !CB.blade.dir && !CB.sword.userData.pick
  let model, vein = 0
  window.cloakQA = {
    views,
    async equip(id) {
      d.teleport(560, 240)
      tick(45)
      check(stowed() && (inv.P.style === id || inv.equipSword(id)), '無法換劍 ' + id)
      model = { plain: 'SW1', steel: 'SW2', copper: 'SW3' }[id]
      await loaded(() => CB.sword.children[0]?.name === model, model)
      tick(8)
    },
    shot(stage) {
      const b = CB.blade
      if (stage === 'draw') {
        d.tryAttack()
        until(() => b.dir === 1 && b.p >= .45, stage)
      } else if (stage === 'raise') {
        for (let i = 0; i < 2; i++) {
          until(() => CB.atk?.code === i, '連擊 ' + i)
          until(() => !CB.atk, '收招')
          d.tryAttack()
        }
        until(() => CB.atk?.code === 2 && CB.atk.t >= .12, stage)
      } else if (stage === 'chop') {
        until(() => CB.atk?.code === 2 && CB.atk.t >= CB.atk.hit, stage)
      } else if (stage === 'sheathe') {
        until(() => b.dir === -1 && b.p <= .55, stage)
      } else if (stage === 'pick') {
        until(stowed, '收劍')
        const { v } = VEINV[vein++]
        d.teleport(v.X - 1.85 * Math.sin(v.face), v.Y - 1.85 * Math.cos(v.face))
        d.P.head = v.face
        tick(17)
        window.__mine.start(v.id)
        until(() => MN.on && !MN.draw && MN.t >= .17, stage)
      } else if (stage === 'hit1' || stage === 'hit2') {
        until(() => MN.on && MN.hit === Number(stage.at(-1)), stage)
      } else if (stage === 'return') {
        until(() => !MN.on && stowed() && CB.sword.children[0]?.name === model, stage)
      }
      check(inv.P.cloak === 'cloak_wolf' && (!node || cloakVisible()), '披肩未穿戴或節點隱藏')
      const pick = !!CB.sword.userData.pick
      check(pick === ['pick', 'hit1', 'hit2'].includes(stage), '武器狀態錯誤')
      if (!pick) check(CB.sword.children[0]?.name === model, '劍模型錯誤')
      return { stage, sex, hair, shoulder, model, pick, blade: b.p, clip: d.heroCur,
        attack: CB.atk?.A.name, mining: MN.on ? MN.t : null, node, images: views() }
    }
  }
}
