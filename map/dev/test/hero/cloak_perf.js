async ([names, mats]) => {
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
    b.matrixWorld.fromArray(mats[i])
    return b
  })
  const sk = new T.SkinnedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial())
  sk.bind(
    new T.Skeleton(
      bones,
      bones.map(() => new T.Matrix4()),
    ),
    new T.Matrix4(),
  )
  sk.visible = false
  scene.add(sk)
  let w = createCloakWear(T, '/wolf.glb')
  await w.load()
  w.apply(scene, 'm', true)
  await new Promise((ok) => setTimeout(ok, 10))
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
      let a = performance.now()
      for (let t = 0; t < 4; t++) r.render(scene, cam)
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pix)
      if (n > 3) rows[i].push((performance.now() - a) / 4)
    }
  return [r.info.render, rows.map((a) => a.sort((a, b) => a - b)[11]), gl.getError()]
}
