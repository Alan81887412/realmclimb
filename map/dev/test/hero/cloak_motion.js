async () => {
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
    seat: 'MH_IDLE0',
  }
  const bone = (n) => root.getObjectByName('mixamorig' + n)
  // map 目前沒有坐下入口。載入萬獸原野 js/game.js 營火實際的四秒動畫，
  // 用世界空間骨段方向轉接 KayKit → Mixamo，沒有手填姿勢角度。
  const library = await (await fetch('/assets/chars.json')).json()
  const bytes = Uint8Array.from(atob(library.Knight), (c) => c.charCodeAt(0))
  const gltf = await new Promise((ok, no) => new T.GLTFLoader().parse(bytes.buffer, '', ok, no))
  const source = gltf.scene,
    sitting = new T.AnimationMixer(source)
  const clip = gltf.animations.find((a) => a.name === 'Sit_Floor_Idle')
  sitting.clipAction(clip).play()
  const world = (o) => o.getWorldPosition(new T.Vector3())
  const rotation = (o) => o.getWorldQuaternion(new T.Quaternion())
  const from = (n) => source.getObjectByName(n)
  source.updateMatrixWorld(true)
  const hipRest = world(from('hips'))
  const rest = {}
  source.traverse((o) => {
    if (o.isBone) rest[o.name] = rotation(o)
  })
  function seat(t) {
    sitting.setTime(t * clip.duration)
    body.skeleton.pose()
    d.hero.updateMatrixWorld(true)
    const basis = rotation(bone('Hips').parent)
    function align(n, src, tip, child) {
      const b = bone(n),
        parent = rotation(b.parent).invert()
      const q = tip
        ? new T.Quaternion().setFromUnitVectors(
            world(bone(child)).sub(world(b)).normalize(),
            world(from(tip))
              .sub(world(from(src)))
              .normalize()
              .applyQuaternion(basis),
          )
        : basis
            .clone()
            .multiply(rotation(from(src)))
            .multiply(rest[src].clone().invert())
            .multiply(basis.clone().invert())
      b.quaternion.copy(parent.multiply(q).multiply(rotation(b)))
      b.updateMatrixWorld(true)
    }
    bone('Hips').position.add(world(from('hips')).sub(hipRest))
    align('Hips', 'hips')
    align('Spine', 'spine', 'chest', 'Spine2')
    align('Spine2', 'chest', 'head', 'Neck')
    for (const [s, a] of [
      ['Left', 'l'],
      ['Right', 'r'],
    ]) {
      align(s + 'Arm', 'upperarm' + a, 'lowerarm' + a, s + 'ForeArm')
      align(s + 'ForeArm', 'lowerarm' + a, 'wrist' + a, s + 'Hand')
      align(s + 'UpLeg', 'upperleg' + a, 'lowerleg' + a, s + 'Leg')
      align(s + 'Leg', 'lowerleg' + a, 'foot' + a, s + 'Foot')
      align(s + 'Foot', 'foot' + a, 'toes' + a, s + 'ToeBase')
    }
  }
  const pose = (key, t) => {
    rig?.restore?.()
    mixer.stopAllAction()
    const act = d.heroActs[roles[key]]
    act.reset().play()
    act.time = Math.min(t * act.getClip().duration, act.getClip().duration - 0.0001)
    mixer.update(0)
    if (key === 'seat') seat(t)
    d.hero.updateMatrixWorld(true)
    if (key === 'draw' || key === 'sheathe') rig?.pose(key === 'draw' ? t : 1 - t, key === 'sheathe')
    else rig?.pose(['idle', 'walk', 'run', 'sprint', 'seat'].includes(key) ? 0 : 1, false)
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
    for (const key in roles) {
      data.frames[key] = []
      for (let i = 0; i <= steps; i++) {
        pose(key, i / steps)
        data.frames[key].push(matrices())
      }
    }
    return JSON.stringify(data)
  }
  if (!root.userData.cloak.fit || !cloth.material.skinning || !cloth.customDepthMaterial.skinning || cloth.skeleton !== body.skeleton)
    throw Error('披肩未啟用共用蒙皮')
}
