;async ([names, poses, body]) => {
  const { createCloakWear } = await import('/cloak_wear.mjs')
  const T = THREE,
    r = new T.WebGLRenderer(),
    cam = new T.OrthographicCamera(-0.72, 0.72, 0.72, -0.72, 0.01, 12),
    scene = new T.Scene()
  r.setSize(288, 288)
  cam.position.set(0, 1, 3)
  scene.add(new T.HemisphereLight(0xffffff, 0xdad6cc, 1.05))
  const bones = names.map((name, i) => {
    let b = new T.Bone()
    b.name = name
    b.matrixWorld.fromArray(poses[0][i])
    return b
  })
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(body.p, 3))
  geo.setAttribute('skinIndex', new T.Uint16BufferAttribute(body.j, 4))
  geo.setAttribute('skinWeight', new T.Float32BufferAttribute(body.w, 4))
  geo.setIndex(body.f)
  const sk = new T.SkinnedMesh(geo, new T.MeshBasicMaterial())
  sk.bind(
    new T.Skeleton(
      bones,
      bones.map(() => new T.Matrix4()),
    ),
    new T.Matrix4(),
  )
  sk.visible = false
  scene.add(sk)
  const w = createCloakWear(T, '/wolf.glb', true)
  await w.load()
  w.apply(scene, 'm', true)
  for (let n = 0; n < 500 && !scene.userData.cloak; n++) await new Promise((ok) => setTimeout(ok, 10))
  if (!scene.userData.cloak.fit) throw Error('求解器未啟用')
  if (!scene.userData.cloak.mesh.geometry.attributes.mantle) throw Error('頂點修正未啟用')
  const skip = scene.onBeforeRender
  const c = scene.userData.cloak.mesh,
    m = c.material,
    base = m.clone(),
    gl = r.getContext(),
    pix = new Uint8Array(4),
    rows = [[], [], []]
  for (let n = 0; n < 27; n++)
    for (let j = 0; j < 3; j++) {
      let i = (n + j) % 3
      c.visible = i > 0
      c.material = i === 1 ? base : m
      scene.onBeforeRender = i === 2 ? w.render : skip
      let a = performance.now()
      for (let t = 0; t < 4; t++) {
        const pose = poses[(4 * n + t) % poses.length]
        for (let b = 0; b < bones.length; b++) bones[b].matrixWorld.fromArray(pose[b])
        r.render(scene, cam)
      }
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pix)
      if (n > 3) rows[i].push((performance.now() - a) / 4)
    }
  return [r.info.render, rows.map((a) => a.sort((a, b) => a - b)[11]), gl.getError()]
}
