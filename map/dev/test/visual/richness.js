// 正式場景另畫一遍識別圖，深度測試保留近物遮蔽。地表與水只寫深度及輪廓。
() => {
  const T = THREE,
    d = __dbg,
    v = __v6,
    a = routeData,
    r = d.renderer,
    c = d.camera,
    scene = d.scene
  const W = 384,
    H = 216,
    rt = new T.WebGLRenderTarget(W, H),
    buf = new Uint8Array(W * H * 4)
  const keys = ['背景'],
    names = new WeakMap(),
    cache = new Map()
  const tag = (o, n) => {
    if (o?.isObject3D) names.set(o, n)
  }
  for (const f of v.FOOT) tag(f.root, f.asset)
  for (const [n, obj] of [['WL1', v.WALLM], ['TW1', v.TOWERM], ...a.BRM.map((b) => [b.key || 'BR1', b])])
    for (const im of obj.ims) tag(im, n)
  for (const [t, levels] of Object.entries(d.s1M))
    for (const o of Object.values(levels)) tag(o, a.S1T[t])
  for (const [t, levels] of Object.entries(d.cvM))
    for (const o of Object.values(levels)) tag(o, t.toUpperCase())
  for (const src of [a.treeNear, a.treeFar])
    for (const [k, o] of Object.entries(src)) tag(o, k.replace('_tr', ''))
  for (const obj of [d.hero, ...d.MOBS.map((m) => m.g), ...v.NPCMIX.map((m) => m.g)]) tag(obj, '跳過')
  function style(o, m) {
    if (!o.isMesh || o.isSkinnedMesh || o === a.sky || o.userData.bob !== undefined) return
    for (let q = o; q; q = q.parent) if (names.has(q)) return names.get(q)
    if (
      o === a.grass ||
      o === a.terrain ||
      m === a.waterMat ||
      m.polygonOffset ||
      (o.geometry.type === 'PlaneGeometry' && !o.isInstancedMesh)
    )
      return '背景'
    if (m.uniforms?.atlas || m.uniforms?.fogK) return '遠景'
    if (m.transparent || !m.fog) return
    if (o.userData.pile) return 'PL1'
    if (o.userData.style) return o.userData.style
    return '程式幾何'
  }
  const vs = `varying vec3 viewPos;varying vec2 tex;
 void main(){vec4 p=vec4(position,1.);
 #ifdef USE_INSTANCING
 p=instanceMatrix*p;
 #endif
 tex=uv;viewPos=(modelViewMatrix*p).xyz;
 gl_Position=projectionMatrix*vec4(viewPos,1.);}`
  const fs = `varying vec3 viewPos;varying vec2 tex;uniform float id;
 #ifdef CUT
 uniform sampler2D img;uniform float cut;
 #endif
 void main(){
 #ifdef CUT
 if(texture2D(img,tex).a<cut) discard;
 #endif
 float d=length(viewPos);
 gl_FragColor=vec4(id,(d>=8.&&d<=60.)?1.:0.,1.,1.);}`
  function proxy(m, name) {
    const key = name + '|' + m.side + '|' + (m.alphaTest || name === '遠景' ? m.id : '')
    if (cache.has(key)) return cache.get(key)
    let p
    if (name === '遠景') {
      p = m.clone()
      p.uniforms = m.uniforms
      const end = p.fragmentShader.lastIndexOf('}')
      p.fragmentShader = p.fragmentShader.slice(0, end) + '\n gl_FragColor=vec4(0.,0.,1.,1.);\n}'
      p.transparent = false
      p.depthWrite = true
    } else {
      let i = keys.indexOf(name)
      if (i < 0) i = keys.push(name) - 1
      if (i > 255) throw Error('識別色不足')
      const cut = m.alphaTest && m.map
      p = new T.ShaderMaterial({
        side: m.side,
        vertexShader: vs,
        fragmentShader: fs,
        defines: cut ? { CUT: 1 } : {},
        uniforms: { id: { value: i / 255 }, img: { value: m.map }, cut: { value: m.alphaTest } },
      })
    }
    p.toneMapped = false
    cache.set(key, p)
    return p
  }
  function mask() {
    const draw = r.renderBufferDirect,
      shadow = r.shadowMap.enabled,
      clear = r.getClearColor(new T.Color()),
      alpha = r.getClearAlpha(),
      bg = scene.background
    try {
      r.renderBufferDirect = function (camera, s, g, m, o, group) {
        const name = style(o, m)
        if (name && name !== '跳過') return draw.call(this, camera, s, g, proxy(m, name), o, group)
      }
      scene.background = null
      r.shadowMap.enabled = false
      r.setClearColor(0, 1)
      r.setRenderTarget(rt)
      r.render(scene, c)
      r.readRenderTargetPixels(rt, 0, 0, W, H, buf)
      if (r.getContext().isContextLost() || r.getContext().getError()) throw Error('識別圖繪製失敗')
    } finally {
      r.setRenderTarget(null)
      r.renderBufferDirect = draw
      r.shadowMap.enabled = shadow
      r.setClearColor(clear, alpha)
      scene.background = bg
    }
    let s = ''
    for (let i = 0; i < buf.length; i += 16384) s += String.fromCharCode(...buf.subarray(i, i + 16384))
    return btoa(s)
  }
  // 一站內固定時鐘，預載與拍攝各跑一次相同鏡位。
  function aim(j) {
    d.cam.yaw = d.P.head = (j * Math.PI) / 4
    a.reset()
    d.frame(1, 0)
    a.wall()
  }
  window.rich = {
    move(i) {
      const draw = r.render
      try {
        r.render = () => {}
        return sweep.move(i)
      } finally {
        r.render = draw
      }
    },
    take([j, baseline]) {
      const draw = r.render
      try {
        r.render = () => {}
        aim(j)
      } finally {
        r.render = draw
      }
      // 出生時視角動畫偶爾尚未結束。重拍沿用基準投影，保留正式碰撞決定的相機位置。
      if (baseline) {
        c.projectionMatrix.fromArray(baseline, 16)
        c.projectionMatrixInverse.copy(c.projectionMatrix).invert()
        a.wall()
      }
      r.render(scene, c)
      const jpg = r.domElement.toDataURL('image/jpeg', 0.9).split(',')[1]
      return {
        jpg,
        mask: mask(),
        keys,
        pose: [...c.matrixWorld.elements, ...c.projectionMatrix.elements],
        player: [d.P.X, d.P.Y, d.P.y],
        W,
        H,
      }
    },
  }
}
