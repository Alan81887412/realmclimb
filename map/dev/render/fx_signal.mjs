// 12-17 萊特岬信號燈與遠岸第一盞燈的點燈特效（製作人：原本點燈的光和音效「很假」，要做到城鎮營火的水準）。
// 原本是一張圓形光點貼圖＋一根實心半透明圓錐。改成：
//   燈芯：小火焰（沿用營火的著色器）＋燈罩內暖光暈，平常微微閃動；
//   閃亮：光暈瞬間放大（核心白熱、外圈橘黃、左右一道細長光芒），往外擴散一圈光環，噴出一把火星，
//         地面／觀測台照出一片暖光，朝指定方向打出一道「有體積感」的光束（中心亮、邊緣柔、越遠越淡、裡面有浮塵在飄）；
//   遠岸的燈離萊特岬約 120 m：光暈有最小螢幕尺寸，遠看也不會縮成一個點。
// 全部加法混合、不寫深度、自己算霧（跟營火相同的指數霧），不新增場景燈光（加燈光會讓所有材質重新編譯）。
// 每幀 update(dt) 只改 uniform，不建立物件。座標用場景世界公尺（E(X,Y,y) 換算後的值）。

const NOISE = 'float fh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}' +
  'float fn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(fh(i),fh(i+vec2(1,0)),f.x),mix(fh(i+vec2(0,1)),fh(i+vec2(1,1)),f.x),f.y);}'
const FOG = 'uniform float fD;varying float vFd;'
const fogK = 'exp(-fD*fD*vFd*vFd)'

// 閃一下的亮度曲線：0.07 秒衝到頂、停 0.18 秒、之後指數衰減
export function pulse(t, decay = 1.1) {
  if (t < 0) return 0
  if (t < 0.07) return t / 0.07
  if (t < 0.25) return 1
  return Math.exp(-(t - 0.25) / decay * 2.3)
}

export function createSignalFx(T, scene, { renderer, fire = null }) {
  const additive = { transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false }
  const fogU = () => ({ value: scene.fog?.density ?? 0.005 })
  const lamps = []
  const pr = renderer.getPixelRatio()

  // 光暈：面向鏡頭的方片，半徑用世界公尺，但不小於 minPx 像素（遠岸的燈）
  const haloMat = (color) => new T.ShaderMaterial(Object.assign({
    uniforms: { uI: { value: 0 }, uR: { value: 1 }, uMin: { value: 14 }, uMax: { value: 160 }, uPush: { value: 0 }, uC: { value: new T.Color(color) }, uT: { value: 0 }, fD: fogU(), uVH: { value: 800 } },
    vertexShader: 'uniform float uR,uMin,uMax,uVH,uPush;varying vec2 vP;' + FOG +
      'void main(){vP=position.xy;vec4 mv=modelViewMatrix*vec4(0.,0.,0.,1.);vFd=-mv.z;' +
      'float px=uR*projectionMatrix[1][1]*uVH*.5/max(.1,-mv.z);float r=uR*clamp(px,uMin,uMax*uVH/720.)/max(px,.001);mv.z+=uPush;' +
      'mv.xy+=position.xy*r*2.;gl_Position=projectionMatrix*mv;}',
    fragmentShader: NOISE + 'uniform float uI,uT;uniform vec3 uC;varying vec2 vP;' + FOG +
      'void main(){float r=length(vP)*2.;if(r>1.)discard;' +
      'float core=exp(-r*r*60.);float glow=pow(max(0.,1.-r),2.6)*.42+exp(-r*r*12.)*.5;' +
      'float streak=exp(-abs(vP.y)*90.)*pow(max(0.,1.-abs(vP.x)*2.),1.5)*.85;float th=atan(vP.y,vP.x)+uT*.15;float star=pow(abs(cos(th*2.)),48.)*exp(-r*3.2)*.9+pow(abs(cos(th*2.+.785)),90.)*exp(-r*5.)*.5;' +
      'float fl=.9+.1*fn(vec2(uT*7.,3.1));' +
      'vec3 col=uC*glow+mix(uC,vec3(1.,.97,.9),.7)*(streak+star)*smoothstep(.35,1.,uI)+vec3(1.,.98,.92)*core*1.6;' +
      'gl_FragColor=vec4(col*uI*fl*' + fogK + ',1.);}',
  }, additive))

  // 擴散光環
  const ringMat = (color) => new T.ShaderMaterial(Object.assign({
    uniforms: { uK: { value: 1 }, uR: { value: 1 }, uC: { value: new T.Color(color) }, fD: fogU(), uVH: { value: 800 }, uMin: { value: 30 } },
    vertexShader: 'uniform float uR,uMin,uVH;varying vec2 vP;' + FOG +
      'void main(){vP=position.xy;vec4 mv=modelViewMatrix*vec4(0.,0.,0.,1.);vFd=-mv.z;' +
      'float px=uR*projectionMatrix[1][1]*uVH*.5/max(.1,-mv.z);float r=uR*max(1.,uMin/max(px,.001));' +
      'mv.xy+=position.xy*r*2.;gl_Position=projectionMatrix*mv;}',
    fragmentShader: 'uniform float uK;uniform vec3 uC;varying vec2 vP;' + FOG +
      'void main(){if(uK>=1.)discard;float r=length(vP)*2.;float w=.22+.25*uK;float a=exp(-pow((r-mix(.1,.9,uK))/w,2.))*smoothstep(1.,.7,r)*(1.-uK)*(1.-uK)*.22;' +
      'gl_FragColor=vec4(uC*a*' + fogK + ',1.);}',
  }, additive))

  // 光束：開口圓錐，起點細、末端寬；中心沿視線最亮（側面看邊緣柔），越遠越淡，裡面有浮塵
  const beamMat = (color) => new T.ShaderMaterial(Object.assign({
    uniforms: { uI: { value: 0 }, uC: { value: new T.Color(color) }, uT: { value: 0 }, fD: fogU() },
    side: T.DoubleSide,
    vertexShader: 'varying float vV;varying vec3 vN,vE;varying vec2 vA;' + FOG +
      'void main(){vV=uv.y;vA=vec2(uv.x,uv.y);vec4 mv=modelViewMatrix*vec4(position,1.);vFd=-mv.z;vE=-mv.xyz;vN=normalMatrix*normal;gl_Position=projectionMatrix*mv;}',
    fragmentShader: NOISE + 'uniform float uI,uT;uniform vec3 uC;varying float vV;varying vec3 vN,vE;varying vec2 vA;' + FOG +
      'void main(){float f=abs(dot(normalize(vN),normalize(vE)));float edge=pow(f,2.2);' +
      'float len=pow(1.-vV,1.8)*smoothstep(0.,.04,vV);' +
      'float dust=.65+.35*fn(vec2(vA.x*24.+uT*.3,vV*30.-uT*1.6))*fn(vec2(vA.x*9.,vV*11.-uT*.7));' +
      'float a=(edge*.85+.15)*len*dust*uI*1.1;gl_FragColor=vec4(mix(uC,vec3(1.,.96,.86),.45)*a*' + fogK + ',1.);}',
  }, additive))

  // 地面暖光：平放的圓片，邊緣柔、輕微閃動
  const poolMat = (color) => new T.ShaderMaterial(Object.assign({
    uniforms: { uI: { value: 0 }, uC: { value: new T.Color(color) }, uT: { value: 0 }, fD: fogU() },
    vertexShader: 'varying vec2 vUv;' + FOG + 'void main(){vUv=uv;vec4 mv=modelViewMatrix*vec4(position,1.);vFd=-mv.z;gl_Position=projectionMatrix*mv;}',
    fragmentShader: NOISE + 'uniform float uI,uT;uniform vec3 uC;varying vec2 vUv;' + FOG +
      'void main(){float d=length(vUv-.5)*2.;float a=pow(max(0.,1.-d),2.4)*(.85+.15*fn(vec2(uT*5.,1.7)));gl_FragColor=vec4(uC*a*uI*.55*' + fogK + ',1.);}',
  }, additive))

  // 火星：每顆有自己的方向與速度，位置在著色器裡用「距離上次閃亮的秒數」算，CPU 不逐顆更新
  const sparkMat = (color) => new T.ShaderMaterial(Object.assign({
    uniforms: { uK: { value: 9 }, uS: { value: 1 }, uC: { value: new T.Color(color) }, fD: fogU(), pr: { value: pr } },
    vertexShader: 'attribute vec4 aD;uniform float uK,uS,pr;varying float vA;' + FOG +
      'void main(){float life=.7+aD.w*.9;float u=uK/life;vec3 p=aD.xyz*uS*(1.-exp(-uK*2.6))*2.2;p.y-=uK*uK*1.6*uS;' +
      'vec4 mv=modelViewMatrix*vec4(p,1.);vFd=-mv.z;vA=u<1.?(1.-u)*(1.-u):0.;gl_PointSize=(2.+aD.w*2.5)*pr*min(3.,6./max(1.,-mv.z))*uS;gl_Position=projectionMatrix*mv;}',
    fragmentShader: 'uniform vec3 uC;varying float vA;' + FOG +
      'void main(){if(vA<=0.)discard;vec2 d=gl_PointCoord-.5;float a=smoothstep(.5,.05,length(d))*vA;gl_FragColor=vec4(mix(uC,vec3(1.,.9,.6),.5)*a*1.4*' + fogK + ',1.);}',
  }, additive))

  const quad = new T.PlaneGeometry(1, 1)
  // 燈球本體發亮：比燈球大一點的球殼，加法混色。邊緣（掠射角）最亮、中心透出暖光，看起來像玻璃球裡亮著燈
  const globeMat = (color) => new T.ShaderMaterial(Object.assign({
    uniforms: { uI: { value: 0 }, uC: { value: new T.Color(color) }, uT: { value: 0 }, fD: fogU() },
    vertexShader: 'varying vec3 vN,vE;' + FOG + 'void main(){vec4 mv=modelViewMatrix*vec4(position,1.);vFd=-mv.z;vE=-mv.xyz;vN=normalMatrix*normal;gl_Position=projectionMatrix*mv;}',
    fragmentShader: NOISE + 'uniform float uI,uT;uniform vec3 uC;varying vec3 vN,vE;' + FOG +
      'void main(){float f=abs(dot(normalize(vN),normalize(vE)));float rim=pow(1.-f,2.);float body=pow(f,1.5);' +
      'float fl=.88+.12*fn(vec2(uT*6.,.7));vec3 col=uC*(rim*.9+body*.75)+vec3(1.,.95,.8)*pow(f,6.)*.9*smoothstep(.4,1.2,uI);' +
      'gl_FragColor=vec4(col*uI*fl*' + fogK + ',1.);}',
  }, additive))
  const sparkGeo = (n, seed) => {
    const g = new T.BufferGeometry(), D = new Float32Array(n * 4)
    let s = seed
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, up = 0.2 + rnd() * 0.9, sp = 0.6 + rnd() * 1.4
      D[i * 4] = Math.cos(a) * sp; D[i * 4 + 1] = up * sp; D[i * 4 + 2] = Math.sin(a) * sp; D[i * 4 + 3] = rnd()
    }
    g.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(n * 3), 3))
    g.setAttribute('aD', new T.BufferAttribute(D, 4))
    g.boundingSphere = new T.Sphere(new T.Vector3(), 12)
    return g
  }

  /**
   * 建一盞會點亮的燈。
   * pos：燈芯世界座標；ground：地面暖光的世界座標（y 為地面高）；dir：光束朝向（世界單位向量，會微微上仰）
   * size：整體大小倍率；beamLen：光束長度（公尺）；minPx：光暈最小螢幕半徑（像素）
   */
  function lamp({ pos, ground, dir, size = 1, beamLen = 46, minPx = 10, color = 0xffc46a, flame = true, globe = null }) {
    const L = { lvl: 0, want: 0, t: 99, flashes: [], k: 0, size }
    const root = new T.Group()
    root.position.copy(pos)
    scene.add(root)
    L.halo = new T.Mesh(quad, haloMat(color)); L.halo.renderOrder = 4; L.halo.frustumCulled = false
    L.halo.material.uniforms.uMin.value = minPx * pr
    root.add(L.halo)
    L.ring = new T.Mesh(quad, ringMat(color)); L.ring.renderOrder = 4; L.ring.frustumCulled = false
    root.add(L.ring)
    L.spark = new T.Points(sparkGeo(48, 7 + Math.round(pos.x * 13)), sparkMat(color)); L.spark.renderOrder = 4; L.spark.frustumCulled = false
    L.spark.material.uniforms.uS.value = size
    root.add(L.spark)
    // 光束：圓錐尖端在燈芯，沿 +Y 長出去，再轉到 dir
    // 上端（末端）寬、下端（燈芯）細；Cylinder 的 uv.y 在下端為 0、上端為 1，正好是「離燈芯多遠」
    const cg = new T.CylinderGeometry(5.5 * size, 0.35 * size, beamLen, 28, 1, true)
    cg.translate(0, beamLen / 2, 0)
    L.beam = new T.Mesh(cg, beamMat(color)); L.beam.renderOrder = 4; L.beam.frustumCulled = false
    const d = dir.clone().normalize(); d.y += 0.08; d.normalize()
    L.beam.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d)
    L.beam.visible = false
    root.add(L.beam)
    L.pool = new T.Mesh(quad, poolMat(color)); L.pool.renderOrder = 2
    L.pool.rotation.x = -Math.PI / 2
    L.pool.position.set(ground.x - pos.x, ground.y - pos.y + 0.08, ground.z - pos.z)
    L.pool.scale.setScalar(16 * size)
    root.add(L.pool)
    // 燈芯小火焰（營火同款著色器），只在點亮後顯示；地面那片營火暖光不要
    if (flame && fire) {
      const parts = fire(pos, 0.32 * size)
      L.fire = parts
      parts[2].visible = false
    }
    if (globe) {
      L.globe = new T.Mesh(new T.SphereGeometry(globe.r * 1.06, 24, 16), globeMat(color)); L.globe.renderOrder = 4
      L.globe.position.y = globe.y
      root.add(L.globe)
      // 光暈、火星、光環中心移到燈球；光暈往鏡頭推過球面，中心不被球擋住
      for (const o of [L.halo, L.ring, L.spark, L.beam]) o.position.y = globe.y
      L.halo.material.uniforms.uPush.value = globe.r * 1.1
    }
    L.fogUniforms = [L.halo, L.ring, L.spark, L.beam, L.pool, L.globe].filter(Boolean).map(m => m.material.uniforms.fD)
    L.root = root
    L.set = (v, now = false) => { L.want = v; if (now) L.lvl = v }
    L.flash = (strength = 1) => { L.t = 0; L.k = strength; L.lvl = Math.max(L.lvl, L.want) }
    lamps.push(L)
    return L
  }

  let time = 0
  const vh = { value: 800 }
  function update(dt, fogDensity) {
    time += dt
    vh.value = renderer.domElement.height || 800
    for (const L of lamps) {
      L.t += dt
      L.lvl += (L.want - L.lvl) * Math.min(1, dt * 2.5)
      const p = pulse(L.t) * L.k
      const steady = L.lvl * (0.9 + 0.1 * Math.sin(time * 9.1 + L.size) * Math.sin(time * 5.3))
      const H = L.halo.material.uniforms
      H.uI.value = Math.min(1.45, steady * 0.9 + p * 1.1)
      H.uR.value = L.size * (1.2 + p * 2.2)
      H.uT.value = time; H.uVH.value = vh.value
      // 光環和火星消散後停止送繪，避免持續繪製放大的透明光環。
      L.ring.visible = L.t < 1.1
      L.spark.visible = L.t < 1.6
      const R = L.ring.material.uniforms
      R.uK.value = Math.min(1, L.t / 1.1); R.uR.value = L.size * (1.5 + L.t * 16); R.uVH.value = vh.value
      L.spark.material.uniforms.uK.value = L.t
      const B = L.beam.material.uniforms
      const bp = pulse(L.t, 1.6) * L.k
      B.uI.value = bp; B.uT.value = time
      L.beam.visible = bp > 0.01
      const P = L.pool.material.uniforms
      P.uI.value = steady * 0.5 + p * 1.6; P.uT.value = time
      L.halo.visible = H.uI.value > 0.003
      L.pool.visible = P.uI.value > 0.003
      if (L.fire) { const on = L.lvl > 0.05; L.fire[0].visible = on; L.fire[1].visible = on }
      if (L.globe) { const G = L.globe.material.uniforms; G.uI.value = Math.min(1.6, steady * 0.75 + p * 1.2); G.uT.value = time; L.globe.visible = G.uI.value > 0.003 }
      if (fogDensity != null) for (const u of L.fogUniforms) u.value = fogDensity
    }
  }
  return { lamp, update, lamps }
}
