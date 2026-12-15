import { createFX } from '../render/fx.mjs'
const T = THREE,
  step = 1 / 60
export async function setup(game) {
  const { scene, renderer, hero, sword, sex, SK, FEEL } = game
  const definitions = await (await fetch('./dev/fx/presets.json')).json()
  const fx = createFX(T, scene, definitions)
  const { scene: wolf } = await new T.GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .loadAsync('./g/wolf.json')
  const box = new T.Box3().setFromObject(wolf),
    size = box.getSize(new T.Vector3())
  wolf.scale.setScalar(1.94 / Math.max(size.x, size.z))
  wolf.rotation.y = Math.PI
  wolf.position.y = -box.min.y * wolf.scale.x
  wolf.traverse((o) => {
    if (o.isMesh) o.frustumCulled = false
  })
  const plane = new T.Mesh(
    new T.PlaneGeometry(100, 100),
    new T.ShaderMaterial({
      extensions: { derivatives: true },
      vertexShader: `varying vec2 coord;
 void main(){coord=position.xy*2.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 coord;
 void main(){
 vec2 w=fwidth(coord);
 vec2 d=abs(fract(coord-.5)-.5)/max(w,vec2(.0001));
 float grid=(1.-smoothstep(.1,1.,min(d.x,d.y)))*(1.-smoothstep(.02,.15,max(w.x,w.y)));
 gl_FragColor=vec4(vec3(.16,.192,.23)+.095*grid,1.);
 }`,
    }),
  )
  plane.rotation.x = -Math.PI / 2
  plane.position.y = -0.013
  const sun = new T.DirectionalLight(0xffedd0, 1.32)
  sun.position.set(4, 7, 3)
  const rim = new T.DirectionalLight(0x8dbfff, 1.42)
  rim.position.set(-3, 3, -5)
  scene.background = new T.Color(0x20242e)
  scene.fog = null
  scene.environment = null
  scene.add(wolf, plane, sun, rim, new T.HemisphereLight(0xfff3df, 0x97a8c9, 1.12))
  for (const o of [wolf, hero]) {
    const m = new T.Mesh(
      new T.CircleGeometry(1, 40),
      new T.MeshBasicMaterial({ color: 0x0e131a, transparent: true, opacity: 0.6 }),
    )
    m.rotation.x = -Math.PI / 2
    m.position.y = 0.006
    m.scale.set(0.39, o === wolf ? 0.84 : 0.41, 1)
    scene.add(m)
    o.userData.shadow = m
  }
  const canvas = renderer.domElement
  document.body.replaceChildren(canvas)
  canvas.style.cssText = 'display:block;width:100%;height:100%;position:absolute;inset:0;'
  renderer.shadowMap.enabled = false
  renderer.setPixelRatio(1)
  renderer.outputEncoding = T.sRGBEncoding
  renderer.toneMapping = T.NoToneMapping
  renderer.autoClear = true
  renderer.setScissorTest(true)
  const cam = new T.PerspectiveCamera(36, 1, 0.4, 150)
  const point = new T.Vector3(0, 0.82, 1.36),
    root = new T.Vector3()
  const options = { id: 'cleave', old: false, hit: true, low: false, tier: 2, seed: 29 }
  let S,
    frame,
    t,
    impact,
    rng,
    clip,
    old,
    width,
    height,
    dual = true
  const random = () => (rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) / 4294967296
  function reset(p) {
    Object.assign(options, p)
    const { id, tier, hit, seed, low } = options
    frame = t = clip = 0
    impact = false
    rng = seed >>> 0
    old = options.old && id !== 'fireArc'
    S = game.clearCast(id === 'fireArc' ? 'cleave' : id, tier, old)
    wolf.position.z = hit ? 2.19 : 6.8
    wolf.visible = hit
    wolf.userData.shadow.visible = hit
    wolf.userData.shadow.position.z = wolf.position.z
    fx.reset()
    fx.quality(low)
    if (!options.old && !options.off) fx.start(id, S.cast, S.at, tier, sex, seed)
  }
  function tick() {
    frame++
    // 依正式遊戲 cbTime 套命中慢放，舊版環和閃光沿用實時時鐘。
    const dt = game.cbTime(step)
    t += dt
    const orig = Math.random
    if (old) Math.random = random
    let ms = 0
    try {
      const crossing = !impact && t >= S.at
      const grade = 2
      if (crossing && old && options.id !== 'fireArc' && options.hit) game.impactFX(point, grade)
      clip = game.poseFX(dt, old, step)
      const begin = performance.now()
      if (crossing) {
        impact = true
        if (options.hit) fx.hit(wolf, point, grade, false)
        else fx.miss()
      }
      root.z = hero.position.z
      fx.update(dt, t, clip, root, 0, sword)
      if (crossing) {
        const hold =
          S.r ? (options.hit ? FEEL.brk.stop : 0.06) : options.hit ? FEEL.heavy.stop : 0
        game.hold(hold)
      }
      ms = performance.now() - begin
    } finally {
      if (old) Math.random = orig
    }
    return ms
  }
  function resize(w, h, both = true) {
    width = w
    height = h
    dual = both
    if (canvas.width !== w || canvas.height !== h) renderer.setSize(w, h, false)
  }
  function render() {
    const w = dual ? width / 2 : width,
      q = !!S.r || options.id === 'reap'
    cam.aspect = w / height
    cam.updateProjectionMatrix()
    renderer.info.autoReset = false
    renderer.info.reset()
    for (let j = 0; j < (dual ? 2 : 1); j++) {
      const zoom = (q ? 2.22 : 1.08) * Math.max(1, 1.32 / cam.aspect)
      cam.position.set(j ? -3.4 : 4.95, j ? (options.id === 'reap' ? 6 : 3.4) : 1.72, j ? 4.6 : 0.1).multiplyScalar(zoom)
      cam.position.z += q ? 0.45 : 0.85
      cam.lookAt(0, options.id === 'judge' ? 1.85 : q ? 0.58 : 1.05, q ? 0.45 : 0.85)
      renderer.setViewport(w * j, 0, w, height)
      renderer.setScissor(w * j, 0, w, height)
      renderer.render(scene, cam)
    }
    return renderer.info.render.calls
  }
  function seek(i, p) {
    if (p || i < frame) reset(p)
    while (frame < i) tick()
    render()
  }
  reset({})
  return {
    reset,
    tick,
    render,
    resize,
    seek,
    canvas,
    renderer,
    fx,
    definitions,
    sex,
    options,
    SK,
    get frame() {
      return frame
    },
    get clip() {
      return clip
    },
    get time() {
      return t
    },
    get at() {
      return S.at
    },
  }
}
