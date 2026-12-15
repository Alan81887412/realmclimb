import { atlas } from './fx_atlas.mjs'

// 座標均為場景世界公尺，+Z 為零度。每個施法者一個播放器，釋放時連同圖集移除。
const clamp = (x) => Math.max(0, Math.min(1, x)),
  TAU = 2 * Math.PI
const vertex = `
attribute vec4 tint;
varying vec4 colorFX;
#ifdef SPRITE
attribute vec4 pose;
attribute vec3 centerFX;
varying vec2 cellUV;
varying float tile;
#endif
void main(){
 colorFX=tint;
 #ifdef SPRITE
 float s=sin(pose.z),c=cos(pose.z);
 vec4 p=viewMatrix*vec4(centerFX,1.);
 p.xy+=mat2(c,s,-s,c)*(position.xy*pose.xy);
 gl_Position=projectionMatrix*p;
 tile=pose.w;
 cellUV=(vec2(mod(tile,4.),floor(tile*.25))+.012+.976*uv)*.25;
 #else
 gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
 #endif
}`
const fragment = `
varying vec4 colorFX;
#ifdef SPRITE
uniform sampler2D sheet;
varying vec2 cellUV;
varying float tile;
#endif
void main(){
 vec4 col=colorFX;
 #ifdef SPRITE
 vec4 v=texture2D(sheet,cellUV);
 col.a*=v.a;
 col.rgb*=v.r;
 if(tile>3.5) col.rgb=mix(col.rgb,vec3(1.,.83,.25),smoothstep(.54,.98,v.r));
 #endif
 gl_FragColor=col;
}`
const CAP = 256,
  HISTORY = 36
export function createFX(T, scene, definitions, { low = false, height = null } = {}) {
  const group = new T.Group(),
    sheet = atlas(T)
  scene.add(group)
  const attr = (g, key, n, count, inst) => {
    const A = inst ? T.InstancedBufferAttribute : T.BufferAttribute
    const a = new A(new Float32Array(count * n), n).setUsage(T.DynamicDrawUsage)
    g.setAttribute(key, a)
    return a
  }
  function mesh(g, inst, opaque) {
    const m = new T.Mesh(
      g,
      new T.ShaderMaterial({
        defines: inst ? { SPRITE: 1 } : {},
        uniforms: { sheet: { value: sheet } },
        transparent: true,
        side: T.DoubleSide,
        depthWrite: false,
        blending: opaque ? T.NormalBlending : T.AdditiveBlending,
        vertexShader: vertex,
        fragmentShader: fragment,
      }),
    )
    m.frustumCulled = false
    m.visible = false
    m.renderOrder = opaque ? 4 : inst ? 7 : 6
    group.add(m)
    return m
  }
  function batch(opaque) {
    const g = new T.InstancedBufferGeometry(),
      quad = new T.PlaneGeometry(1, 1)
    g.index = quad.index
    g.setAttribute('position', quad.attributes.position)
    g.setAttribute('uv', quad.attributes.uv)
    return {
      m: mesh(g, true, opaque),
      n: 0,
      p: attr(g, 'centerFX', 3, CAP, true),
      q: attr(g, 'pose', 4, CAP, true),
      c: attr(g, 'tint', 4, CAP, true),
    }
  }
  // 光效加色、煙石一般透明。刀光與地表圖形共用第三個批次。
  const light = batch(false),
    solid = batch(true)
  const geo = new T.BufferGeometry(),
    xyz = attr(geo, 'position', 3, 4096, false),
    rgba = attr(geo, 'tint', 4, 4096, false),
    surface = mesh(geo, false, false)
  const color = new T.Color(),
    accent = new T.Color(),
    origin = new T.Vector3(),
    tip = origin.clone(),
    base = origin.clone()
  const path = Array.from({ length: HISTORY }, () => ({ a: origin.clone(), b: origin.clone(), time: 0 }))
  const particles = Array.from({ length: CAP }, () => ({
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    l: 0,
    t: 0,
    s: 0,
    r: 0,
    g: 0,
    b: 0,
    k: 0,
    angle: 0,
  }))
  let carry = 0,
    move = '',
    def = null,
    time = 0,
    at = 0,
    cast = 0,
    tier = 1,
    seed = 1,
    paused = false,
    cancelled = false,
    charge = 0,
    impact = -1,
    angle = 0,
    head = 0,
    count = 0,
    next = 0,
    n = 0,
    lastClip = -1,
    missed = false
  function rand() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  function reset() {
    for (let i = 0; i < CAP; i++) particles[i].l = 0
    def = null
    carry = head = count = next = time = charge = 0
    lastClip = impact = -1
    paused = cancelled = missed = false
    light.m.visible = solid.m.visible = surface.visible = false
  }
  function start(id, duration, hitTime, rank = 1, sex = 'm', randomSeed = 29) {
    if (!Object.hasOwn(definitions, id) || !(duration >= hitTime && hitTime > 0))
      throw Error('未知特效或時間錯誤')
    reset()
    move = id
    def = definitions[id]
    seed = randomSeed >>> 0
    cast = duration
    at = hitTime
    tier = Math.max(1, Math.min(3, rank))
    color.set(def.color)
    accent.set(def.accent)
  }
  // 固定環形池。滿載時覆寫最早粒子，命中點直接抄世界座標，不保留目標物件。
  function emit(k, x, y, z, speed, life, size, col, bearing, up) {
    const p = particles[next]
    next = (next + 1) % CAP
    p.x = x
    p.y = y
    p.z = z
    p.vx = Math.sin(bearing) * speed
    p.vz = Math.cos(bearing) * speed
    p.vy = up
    p.angle = rand() * TAU
    p.t = 0
    p.l = life
    p.k = k
    p.s = size
    p.r = col.r
    p.g = col.g
    p.b = col.b
  }
  function amount(v) {
    return Math.min(CAP, Math.max(0, Math.round(v * (low ? 0.46 : 1) * (0.8 + 0.1 * tier))))
  }
  function hit(target, point, grade = 2, blocked = false) {
    if (!def || cancelled || missed) return
    const k = blocked ? 0.45 : 0.6 + 0.2 * grade
    emit(1, point.x, point.y, point.z, 0, 0.14, 1.25 * k, accent, 0, 0)
    for (let i = 0; i < amount(def.sparks * k); i++) {
      const s = def.spread * (0.26 + rand() * 0.74)
      emit(
        0,
        point.x,
        point.y,
        point.z,
        s,
        0.15 + rand() * 0.32,
        0.09 + rand() * 0.26,
        i % 3 ? color : accent,
        TAU * rand(),
        s * (rand() - 0.18),
      )
    }
  }
  function ground(x, z) {
    return height ? height(x, z) : origin.y
  }
  function stomp() {
    for (let i = 0; i < amount(def.dust + def.rocks); i++) {
      const a = rand() * TAU,
        d = 0.23 + rand() * def.radius * 0.42,
        x = origin.x + d * Math.sin(a),
        z = origin.z + d * Math.cos(a)
      if (i < amount(def.rocks))
        emit(
          2,
          x,
          ground(x, z) + 0.08,
          z,
          rand() * 3 + 0.3,
          0.44 + rand() * 0.48,
          0.08 + rand() * 0.22,
          accent,
          a,
          rand() * 4 + 2,
        )
      else
        emit(
          3,
          x,
          ground(x, z) + 0.12,
          z,
          rand() * 2 + 0.7,
          0.53 + rand() * 0.41,
          0.65 + rand() * 0.82,
          accent,
          a,
          0.2 + rand() * 0.6,
        )
    }
  }
  function point(x, y, z, c, a) {
    xyz.setXYZ(n, x, y, z)
    rgba.setXYZW(n++, c.r, c.g, c.b, clamp(a * def.glow))
  }
  function edge(a, b, c, d, opacity, hot) {
    point(a.x, a.y, a.z, color, 0)
    point(b.x, b.y, b.z, hot, opacity)
    point(d.x, d.y, d.z, hot, opacity)
    point(d.x, d.y, d.z, hot, opacity)
    point(c.x, c.y, c.z, color, 0)
    point(a.x, a.y, a.z, color, 0)
  }
  // a、b 為上段內外端點，c、d 為本段內外端點。
  const aa = origin.clone(),
    bb = origin.clone(),
    cc = origin.clone(),
    dd = origin.clone()
  function polar(p, d, a, y) {
    p.set(origin.x + Math.sin(a) * d, 0, origin.z + Math.cos(a) * d)
    p.y = ground(p.x, p.z) + y
  }
  function quake(age) {
    const u = clamp(age / def.life),
      segments = low ? 44 : 80
    if (u < 1)
      for (let j = 0; j < 2; j++) {
        const d = def.radius * (1 - (1 - u) ** 3) * (1 - j * 0.14),
          w = def.width * (j ? 0.36 : 1)
        for (let i = 0; i <= segments; i++) {
          const a = (i * TAU) / segments
          polar(cc, d, a, 0.034)
          polar(dd, d + w, a, 0.047)
          if (i) edge(aa, bb, cc, dd, (1 - u) * (j ? 0.46 : 0.95), j ? color : accent)
          aa.copy(cc)
          bb.copy(dd)
        }
      }
    if (age > 1.2) return
    const rays = Math.min(18, Math.round(def.rays * (low ? 0.63 : 1)))
    for (let j = 0; j < rays; j++) {
      const a = angle + (TAU * j) / rays + Math.sin(j * 37) * 0.13
      for (let i = 0; i <= 12; i++) {
        const x = i / 12,
          d = 0.18 + x * def.radius * (0.74 + 0.16 * Math.sin(j * 5)) * clamp(age / 0.16),
          f = a + (0.24 * Math.sin(73 * j + 23 * i)) / (1 + 0.45 * d)
        polar(cc, d, f, 0.022)
        dd.copy(cc)
        dd.x += Math.cos(f) * 0.09 * (1 - x)
        dd.z -= Math.sin(f) * 0.09 * (1 - x)
        dd.y = ground(dd.x, dd.z) + 0.022
        if (i) edge(aa, bb, cc, dd, (1 - age / 1.2) * (1 - x * 0.6), age < 0.16 ? accent : color)
        aa.copy(cc)
        bb.copy(dd)
      }
    }
  }
  function ribbon() {
    for (let j = 1; j < count; j++) {
      const a = path[(head - j + HISTORY) % HISTORY],
        b = path[(head - j - 1 + HISTORY) % HISTORY]
      const f = 1 - (time - a.time) / def.life
      if (f <= 0) break
      edge(a.a, a.b, b.a, b.b, f * f, def.embers ? color : accent)
      aa.copy(a.b).lerp(a.a, 0.08)
      cc.copy(b.b).lerp(b.a, 0.08)
      edge(aa, a.b, cc, b.b, f, accent)
    }
  }
  // 同一批曲面畫出貼地射程，判定後固定在出招方向。
  function lane(age) {
    if (age >= 0.52) return
    for (let i = 0; i <= 32; i++) {
      const d = i * 0.25
      polar(cc, d, angle, 0.035)
      dd.copy(cc)
      dd.x += Math.cos(angle) * 0.16
      dd.z -= Math.sin(angle) * 0.16
      dd.y = ground(dd.x, dd.z) + 0.035
      if (i) edge(aa, bb, cc, dd, 0.38 * (1 - age / 0.52), color)
      aa.copy(cc)
      bb.copy(dd)
    }
  }
  // 劍身實際掃過的曲面之外，再用薄刃標出判定扇形，兩端收尖。
  function harvest(age) {
    const u = age / 0.36
    if (u >= 1) return
    const steps = low ? 36 : 72
    for (let i = 0; i <= steps; i++) {
      const f = i / steps, a = angle + (f - 0.5) * 0.75 * TAU
      const h = Math.sin(f * Math.PI), w = h * def.width * (1 - u)
      const x = Math.sin(a), z = Math.cos(a)
      dd.set(origin.x + x * def.arc, origin.y + 1 - 0.24 * Math.sin(a-angle), origin.z + z * def.arc)
      cc.set(dd.x - x * w * 1.6, dd.y - w * 0.28, dd.z - z * w * 1.6)
      if (i) {
        edge(aa, bb, cc, dd, (0.22 + h * 0.58) * (1-u), color)
        aa.lerp(bb, 0.9)
        base.copy(cc).lerp(dd, 0.9)
        edge(aa, bb, base, dd, 1-u, accent)
      }
      aa.copy(cc)
      bb.copy(dd)
    }
  }
  // 兩片交叉的金劍，尖端、劍脊、翼狀護手與柄首共用曲面池。
  function judgment(age) {
    if (age < -0.21 || age >= 0.72) return
    const y = origin.y + 8 * (Math.min(0, age) / 0.21) ** 2
    const fade = clamp((0.72 - age) / 0.4)
    for (let j = 0; j < 4; j++) {
      const a = angle + 0.36 + j * TAU / 4
      const x = Math.cos(a), z = Math.sin(a)
      for (let i = 0; i < blade.length; i += 2) {
        const w = blade[i+1]
        cc.set(origin.x, y + blade[i], origin.z)
        dd.set(origin.x + w*x, cc.y, origin.z + w*z)
        if (i) {
          edge(aa, bb, cc, dd, fade, color)
          tip.copy(bb).lerp(aa, 0.82)
          base.copy(dd).lerp(cc, 0.82)
          edge(tip, aa, base, cc, fade * 0.7, accent)
        }
        aa.copy(cc)
        bb.copy(dd)
      }
      if (age < 0 || age >= 0.46) continue
      const w = 0.86 * (1 - age / 0.46)
      aa.set(origin.x + w*x, y, origin.z + w*z)
      bb.copy(origin)
      cc.copy(aa)
      dd.copy(bb)
      cc.y = dd.y = y + 8
      edge(aa, bb, cc, dd, 0.32 * w, color)
    }
  }
  const blade = [-0.25,0, 0.65,0.19, 2.75,0.23, 3.05,0.34, 3.2,0.2,
    3.32,0.94, 3.57,1.04, 3.49,0.13, 4.13,0.09, 4.28,0.2, 4.55,0]
  function crescent(age) {
    const u = clamp(age / 0.29)
    if (u >= 1) return
    const steps = low ? 18 : 34
    for (let i = 0; i <= steps; i++) {
      const f = i / steps,
        a = (f - 0.5) * 2.65,
        d = def.arc * (0.83 + 0.36 * u)
      const x = Math.sin(a) * 0.45,
        z = Math.cos(a),
        y = 1.1 - Math.sin(a) * 0.96
      dd.set(
        origin.x + d * (x * Math.cos(angle) + z * Math.sin(angle)),
        origin.y + y,
        origin.z + d * (z * Math.cos(angle) - x * Math.sin(angle)),
      )
      cc.copy(dd).lerp(origin, 0.26 * Math.sin(Math.PI * f) * def.width)
      if (i) edge(aa, bb, cc, dd, Math.sin(Math.PI * f) * (1 - u), def.embers ? color : accent)
      aa.copy(cc)
      bb.copy(dd)
    }
  }
  // 圖集格 0～3 分別是火星、閃光、碎石、塵土。4 起是火舌序列。
  function updateParticles(dt) {
    light.n = solid.n = 0
    for (let i = 0; i < CAP; i++) {
      const p = particles[i]
      if (!p.l) continue
      p.t += dt
      if (p.t >= p.l) {
        p.l = 0
        continue
      }
      const u = p.t / p.l,
        k = p.k
      if (k === 2 || k === 0) p.vy -= dt * (k === 2 ? 15 : 8)
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.z += p.vz * dt
      if (k === 2 && p.y < ground(p.x, p.z)) {
        p.l = 0
        continue
      }
      const b = k === 2 || k === 3 ? solid : light,
        j = b.n++,
        s = p.s * (k === 3 ? 0.35 + u : k === 1 ? 1 + u : 1 - u * 0.54)
      b.p.setXYZ(j, p.x, p.y, p.z)
      b.q.setXYZW(
        j,
        k === 0 ? s * 0.15 : s,
        k === 4 ? s * 1.55 : s,
        k === 4 ? 0.24 * Math.sin(p.angle) : p.angle + u * (k === 2 ? 7 : 0.3),
        k === 4 ? 4 + Math.floor(u * 12) : k,
      )
      b.c.setXYZW(j, p.r, p.g, p.b, clamp((1 - u) * (k === 3 ? 0.78 : k === 2 ? 2 : def.glow)))
    }
    flush(light)
    flush(solid)
  }
  function flush(b) {
    b.m.visible = b.n > 0
    if (b.n) {
      b.m.geometry.instanceCount = b.n
      b.p.needsUpdate = b.q.needsUpdate = b.c.needsUpdate = true
    }
  }
  // elapsed 判斷出招窗，clipTime 只識別新姿勢。收招以後仍按 dt 推進殘影。
  function update(dt, elapsed, clipTime, root, yaw, sword) {
    if (!def || paused || dt <= 0) return
    time += dt
    n = 0
    if (!cancelled && impact < 0 && elapsed >= at) {
      impact = time
      origin.copy(root)
      angle = yaw
      if (def.radius) stomp()
    }
    if (
      !cancelled &&
      !def.radius &&
      sword &&
      elapsed >= at - def.lead &&
      elapsed <= Math.min(cast, at + def.tail) &&
      clipTime !== lastClip
    ) {
      lastClip = clipTime
      const data = sword.userData
      tip.set(0, data.tipY, 0).applyMatrix4(sword.matrixWorld)
      base.set(0, data.baseY, 0).applyMatrix4(sword.matrixWorld)
      const a = path[head]
      a.time = time
      a.b.copy(tip)
      if (move === 'reap') {
        const dx = tip.x - root.x, dz = tip.z - root.z
        const k = Math.min(2.1, def.arc / Math.max(0.01, Math.hypot(dx, dz)))
        a.b.set(root.x + k * dx, tip.y, root.z + k * dz)
      }
      a.a.copy(tip).lerp(base, def.width)
      head = (head + 1) % HISTORY
      count = Math.min(count + 1, HISTORY)
      carry += amount(def.embers) * Math.min(dt, 0.1) * 60
      for (; carry >= 1; carry--) {
        aa.copy(tip).lerp(base, 0.6 * rand())
        emit(
          4,
          aa.x,
          aa.y,
          aa.z,
          0.55 * rand(),
          0.18 + 0.26 * rand(),
          (0.18 + 0.27 * rand()) * (1 + 0.3 * charge),
          color,
          TAU * rand(),
          0.7 + rand(),
        )
        emit(0, aa.x, aa.y, aa.z, 1.5 * rand(), 0.34, 0.085, accent, TAU * rand(), rand() * 2)
      }
    }
    if (def.radius) {
      if (move === 'judge') {
        if (impact >= 0) judgment(time - impact)
        else if (!cancelled) {
          origin.copy(root)
          angle = yaw
          judgment(elapsed - at)
        }
      }
      if (impact >= 0) quake(time - impact)
    } else {
      ribbon()
      if (impact >= 0) {
        if (move === 'cleave') lane(time - impact)
        if (move === 'reap') harvest(time - impact)
        else crescent(time - impact)
      }
    }
    surface.visible = n > 0
    if (n) {
      geo.setDrawRange(0, n)
      xyz.updateRange.count = n * 3
      rgba.updateRange.count = n * 4
      xyz.needsUpdate = rgba.needsUpdate = true
    }
    updateParticles(dt)
    if ((cancelled || elapsed >= cast) && !n && !light.n && !solid.n) def = null
  }
  function dispose() {
    scene.remove(group)
    for (const m of group.children) {
      m.geometry.dispose()
      m.material.dispose()
    }
    sheet.dispose()
  }
  return {
    group,
    get active() { return !!def },
    start,
    hit,
    update,
    reset,
    dispose,
    miss() {
      missed = true
    },
    cancel() {
      cancelled = true
    },
    stop(v) {
      paused = v
    },
    charge(v) {
      charge = clamp(v)
    },
    quality(v) {
      low = v
    },
  }
}
