const { sex, hair = 0, shots = null } = window.params
localStorage.setItem(LOOKK, btoa(JSON.stringify({ sex, hair })))
await loadHero()
const T = THREE,
  W = await import('./dev/game/cloak_wear.mjs'),
  wear = W.createCloakWear(T, 'm/cloak_wolf.glb')
const root = heroRoot,
  body = W.bodyMesh(root),
  C = CCH.api.C
function put() {
  wear.apply(root, sex, true, C.hairId === 14 ? C.hairObj : null)
}
put()
for (let j = 0; j < 500 && !wear.worn(root); j++) await new Promise((r) => setTimeout(r, 20))
const state = root.userData.cloak,
  cloth = state.mesh
if (!state.fit) throw Error('無姿勢修正')
const v = () => new T.Vector3(),
  tv = v(),
  w = v()
function skin(mesh) {
  const a = mesh.geometry.attributes,
    ps = Array.from({ length: a.position.count }, v),
    bones = mesh.skeleton.bones.map(() => new T.Matrix4())
  function calc() {
    const inv = new T.Matrix4().copy(mesh.matrixWorld).invert()
    bones.forEach((b, i) =>
      b
        .multiplyMatrices(inv, mesh.skeleton.bones[i].matrixWorld)
        .multiply(mesh.skeleton.boneInverses[i])
        .multiply(mesh.bindMatrix),
    )
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i].set(0, 0, 0)
      tv.fromBufferAttribute(a.position, i)
      if (a.mantleInset) tv.addScaledVector(w.fromBufferAttribute(a.mantleInset, i), 0.000001)
      for (let k = 4 * i; k < 4 * i + 4; k++) {
        const f = a.skinWeight.array[k]
        if (f) p.addScaledVector(w.copy(tv).applyMatrix4(bones[a.skinIndex.array[k]]), f)
      }
      if (a.mantle) p.add(w.fromBufferAttribute(a.mantle, i))
      p.applyMatrix4(mesh.matrixWorld)
    }
  }
  calc()
  return { ps, calc }
}
// 每幀重建包圍盒，共用索引樹。最近點落在邊上時取相鄰面的平均法線。
function surface(mesh, ps) {
  const ix = mesh.geometry.index.array,
    tri = [],
    normal = v(),
    point = v(),
    n = v()
  for (let i = 0; i < ix.length; i += 3) tri.push(new T.Triangle(ps[ix[i]], ps[ix[i + 1]], ps[ix[i + 2]]))
  function build(ts, d = 0) {
    const box = new T.Box3()
    if (ts.length < 9) return { box, ts }
    const key = 'xyz'[d % 3],
      mid = ts.length >> 1
    ts.sort((a, b) => a.a[key] - b.a[key])
    return { box, l: build(ts.slice(0, mid), d + 1), r: build(ts.slice(mid), d + 1) }
  }
  const tree = build(tri)
  function fit(node = tree) {
    const { box, l, r, ts } = node
    if (l) return box.copy(fit(l)).union(fit(r))
    box.makeEmpty()
    for (const t of ts) box.expandByPoint(t.a).expandByPoint(t.b).expandByPoint(t.c)
    return box
  }
  let best
  function dist(node, p) {
    return node.box.clampPoint(p, w).distanceToSquared(p)
  }
  function visit(node, p) {
    const { l, r, ts } = node
    if (!l) {
      for (const t of ts) {
        t.closestPointToPoint(p, tv)
        const d = tv.distanceToSquared(p)
        if (!isFinite(d) || d > best + 1e-12) continue
        if (d < best - 1e-12) {
          normal.set(0, 0, 0)
          point.copy(tv)
          best = d
        }
        normal.add(t.getNormal(n))
      }
      return
    }
    let a = dist(l, p),
      b = dist(r, p)
    if (Math.min(a, b) <= best + 1e-12) visit(a < b ? l : r, p)
    if (Math.max(a, b) <= best + 1e-12) visit(a < b ? r : l, p)
  }
  const ray = new T.Ray(),
    dirs = [
      [0.177, 0.37, 1],
      [-1, 0.511, -0.27],
      [0.301, -1, -0.882],
    ].map((d) => v().fromArray(d).normalize())
  function hits(node) {
    if (!ray.intersectsBox(node.box)) return 0
    if (node.l) return hits(node.l) + hits(node.r)
    let count = 0
    for (const t of node.ts) if (ray.intersectTriangle(t.a, t.b, t.c, false, w)) count++
    return count
  }
  function inside(p) {
    ray.origin.copy(p)
    let count = 0
    for (const d of dirs) {
      ray.direction.copy(d)
      count += hits(tree) % 2
    }
    return count >= 2
  }
  return {
    fit,
    near(p, max = 1) {
      best = max * max
      normal.set(0, 0, 0)
      visit(tree, p)
      return Math.sqrt(best) * (w.subVectors(p, point).dot(normal) < 0 && inside(p) ? -1000 : 1000)
    },
  }
}
const B = skin(body),
  F = skin(cloth),
  surf = surface(body, B.ps)
const lining = new Set(
  JSON.parse(
    (await (await fetch('dev/game/cloak_fit.mjs')).text()).match(
      new RegExp('  ' + sex + ': (\\[[^\\]]+\\])'),
    )[1],
  ),
)
const offline = params.bake ? await (await import('./dev/game/cloak_fit.mjs')).collision() : null
const clips = [...new Set(Object.values(heroActs))],
  rows = [],
  pictures = []
const bone = (k) => body.skeleton.bones.find((b) => b.name === 'mixamorig' + k)
// 髮型量測分流
if (shots && !params.bake) {
  await swLoad(swStyle().model || 'SW1')
  scene.background = new T.Color(0x777777)
  scene.fog = null
  renderer.shadowMap.enabled = false
  renderer.setSize(640, 540)
  camera.aspect = 640 / 540
  camera.fov = 37
  camera.near = 0.01
  camera.updateProjectionMatrix()
  hero.visible = true
  ccSRGB(root)
  scene.add(new T.HemisphereLight(0xffffff, 0xdddddd, 0.38))
}
for (const a of [...clips, null]) {
  const name = a?.getClip().name || 'sit-proxy',
    duration = a?.getClip().duration || 1
  if (params.subset && !params.subset.some((x) => x[0] === name)) continue
  if (shots && !shots.some((x) => x[0] === name)) continue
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
  const hz = params.subset || params.bake ? 60 : 30,
    frames = Math.ceil(duration * hz)
  for (let j = 0; j <= frames; j++) {
    if (params.bake && !shots.some((x) => x[0] === name && x[1] === j)) continue
    if (params.subset && !params.subset.some((k) => k[0] === name && k[1] === j)) continue
    const t = Math.min(j / hz, duration)
    if (a) {
      a.time = t
      heroMix.update(0)
    }
    root.updateWorldMatrix(true, true)
    CCH.tick(1 / 30)
    root.updateMatrixWorld(true)
    const tick = performance.now()
    // 跳躍時避免把披片推往冠編長髮移除的耳廓，離線先試較小的位移。
    offline?.soft(Number(name === 'MH_JUMP_AIR'))
    state.fit()
    const ms = performance.now() - tick
    if (shots) {
      const shot = shots.find((x) => x[0] === name && x[1] === j)
      if (!shot) continue
      if (params.bake) {
        const sample = window.sample181,
          off = sample.out,
          mat = new T.Matrix4().fromArray(sample.m, sample.a).invert()
        const rot = new T.Matrix3().setFromMatrix4(mat),
          coeff = []
        for (let i = 0; i < off.length; i += 3)
          coeff.push(
            ...v().fromArray(off, i).applyMatrix3(rot).multiplyScalar(2000).toArray().map(Math.round),
          )
        pictures.push([Array.from(sample.feat), coeff])
        continue
      }
      F.calc()
      const at = bone('Spine2').getWorldPosition(v()),
        pos = F.ps[shot[2]]
      camera.position.copy(pos).sub(at).normalize().multiplyScalar(1.02).add(at)
      camera.lookAt(at)
      camera.updateMatrixWorld()
      renderer.render(scene, camera)
      pictures.push([name, j, renderer.domElement.toDataURL('image/jpeg', 0.94)])
      continue
    }
    B.calc()
    F.calc()
    surf.fit()
    let lo = Infinity,
      hi = -Infinity,
      ii,
      oi,
      num = 0,
      gap = -1,
      gi
    for (const [i, p] of F.ps.entries()) {
      const d = surf.near(p)
      if (lining.has(i) && d > gap) {
        gap = d
        gi = i
      }
      if (d < lo) {
        lo = d
        ii = i
      }
      if (d > hi) {
        hi = d
        oi = i
      }
      if (d < -1) num++
    }
    rows.push([name, j, +lo.toFixed(3), +hi.toFixed(3), ii, oi, num, +gap.toFixed(3), gi, +ms.toFixed(2)])
  }
}
return shots ? pictures : rows
