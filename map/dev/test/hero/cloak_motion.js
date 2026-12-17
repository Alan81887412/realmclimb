;async () => {
  const d = __dbg,
    T = __mpHost.THREE,
    root = d.heroRoot,
    body = root.getObjectByName('Mesh_0'),
    cloth = root.userData.cloak.mesh
  const mixer = d.heroActs.Idle.getMixer(),
    rig = d.CB.blade.rig
  const roles = {
    idle: 'MH_IDLE0',
    walk: 'MH_WALK',
    run: 'Running_A',
    sprint: 'MH_RUN',
    roll: 'MH_ROLL',
    jump: 'MH_JUMP_AIR',
    rise: 'MH_JUMP_START',
    land: 'MH_JUMP_LAND',
    a1: 'MH_A1',
    a2: 'MH_A2',
    a3: 'MH_A3',
    heavy: 'MH_HV',
    dash: '1H_Melee_Attack_Stab',
    quake: 'Jump_Full_Short',
    flurry: '1H_Melee_Attack_Slice_Diagonal',
    flurry2: '1H_Melee_Attack_Slice_Horizontal',
    pierce: '1H_Melee_Attack_Stab',
    block: 'MH_BLOCK',
    draw: 'MH_DRAW',
    sheathe: 'MH_SHEATHE',
    mine: '1H_Melee_Attack_Chop',
    hit: 'MH_HITL',
    hurt: 'MH_HITH',
    fall: 'MH_DEAD',
    spin: 'MH_SPIN',
  }
  const pose = (key, t) => {
    rig?.restore?.()
    mixer.stopAllAction()
    const act = d.heroActs[roles[key]]
    act.reset().play()
    act.time = Math.min(t * act.getClip().duration, act.getClip().duration - 0.0001)
    mixer.update(0)
    d.hero.updateMatrixWorld(true)
    if (key === 'draw' || key === 'sheathe') rig?.pose(key === 'draw' ? t : 1 - t, key === 'sheathe')
    else rig?.pose(['idle', 'walk', 'run', 'sprint'].includes(key) ? 0 : 1, false)
    d.hero.updateMatrixWorld(true)
    d.CCH.tick(1 / 60)
    d.hero.updateMatrixWorld(true)
    body.skeleton.update()
  }
  function geo(o) {
    const g = o.geometry,
      a = g.attributes
    return {
      p: Array.from(a.position.array),
      n: Array.from(a.normal.array),
      j: Array.from(a.skinIndex.array),
      w: Array.from(a.skinWeight.array),
      f: Array.from(g.index.array),
    }
  }
  function matrices() {
    const w = body.matrixWorld.clone().invert()
    return body.skeleton.bones.map(
      (b, i) =>
        new T.Matrix4()
          .multiplyMatrices(w, b.matrixWorld)
          .multiply(body.skeleton.boneInverses[i])
          .multiply(body.bindMatrix).elements,
    )
  }
  window.testPose = pose
  window.poses = roles
  window.extract = (steps) => {
    const data = {
      names: body.skeleton.bones.map((b) => b.name),
      body: geo(body),
      cloth: geo(cloth),
      frames: {},
    }
    if (steps == null) return JSON.stringify(data) // 連續測試只要網格，不碰動畫混合器。
    for (const key in roles) {
      data.frames[key] = []
      for (let i = 0; i <= steps; i++) {
        pose(key, i / steps)
        data.frames[key].push(matrices())
      }
    }
    return JSON.stringify(data)
  }
  if (
    !body.geometry.attributes.mantleInset ||
    !root.userData.cloak.fit ||
    !cloth.material.skinning ||
    !cloth.customDepthMaterial.skinning ||
    cloth.skeleton !== body.skeleton
  )
    throw Error('披肩未啟用共用蒙皮')
}
