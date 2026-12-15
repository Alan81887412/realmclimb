/* 遠端外觀只共用一份烘焙工作區。原型一旦就緒就唯讀，不會建立創角介面。 */
import { avatarParts } from './avatar_parts.mjs'

const colors = {
  skin: 8,
  hairColor: 10,
  hairColorP: 24,
  hairC2: 24,
  eyeColor: 9,
  browColor: 10,
  beardColor: 10,
}
function decode(code, defaults) {
  const look = { ...defaults }
  if (!code || typeof code !== 'string' || code.length > 8192) return look
  try {
    const data = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(code), (c) => c.charCodeAt(0))))
    if (data?.sex === 'f') look.sex = 'f'
    for (const k in defaults) {
      const v = data?.[k]
      if (k === 'sex' || !Number.isFinite(v) || Math.abs(v) > 100) continue
      if (colors[k] && (!Number.isInteger(v) || v < 0 || v >= colors[k])) continue
      if (['head', 'height', 'shoulder'].includes(k) && (v < 0.5 || v > 1.5)) continue
      look[k] = v
    }
  } catch {
    /* 舊版空碼或損壞的碼沿用創角預設 */
  }
  return look
}

async function json(path) {
  const r = await fetch(path, { signal: AbortSignal.timeout(30000) })
  if (!r.ok) throw Error(path)
  return r.json()
}

// 三維頂點與索引由原型持有。只複製會被變形或染色改寫的欄位。
function instanceGeometry(T, src, body) {
  const g = new T.BufferGeometry()
  g.setIndex(src.index)
  for (const [k, a] of Object.entries(src.attributes)) {
    if (!body && k === 'color') continue
    g.setAttribute(k, body && (k === 'position' || k === 'normal') ? a.clone() : a)
  }
  return g
}
function release(mesh, body) {
  if (!mesh) return
  const g = mesh.geometry
  // r128 的 dispose 會連帶刪除共用緩衝，先將非自有欄位卸下。
  g.setIndex(null)
  for (const k in g.attributes)
    if (body ? k !== 'position' && k !== 'normal' : k !== 'color') g.deleteAttribute(k)
  g.dispose()
  mesh.material.dispose()
  mesh.skeleton?.boneTexture?.dispose()
}

// 僅對遠端原型縮圖一次。法線、粗糙度、金屬度在同一性別上共用。
function limitTexture(t, limit) {
  if (!t || t.image.width <= limit) return t
  const cv = document.createElement('canvas')
  cv.width = limit
  cv.height = Math.round(limit * t.image.height / t.image.width)
  cv.getContext('2d').drawImage(t.image, 0, 0, cv.width, cv.height)
  t.image = cv
  t.needsUpdate = true
  return t
}

function atlas(T, b) {
  const m = b.sk.material
  for (const t of [m.normalMap, m.roughnessMap, m.metalnessMap]) limitTexture(t, 1024)
  const f = b.face,
    n = f.TW
  // 頭部的 UV 分散在底圖各處，只有臉及頭皮區域允許覆蓋共用貼圖。
  const mask = new Uint8Array(n * n)
  for (const ts of [f.T, b.scalp.T]) for (const i of ts) mask[i] = 255
  for (let i = 0; i < mask.length; i++) f.base[i * 4 + 3] = mask[i]
  // 把膚色遮罩放進共用底圖的透明通道，身體不需逐人重烘。
  const pixels = new Uint8Array(f.base)
  for (let i = 3; i < pixels.length; i += 4) pixels[i] = 0
  for (let i = 0; i < f.skinIdx.length; i++) pixels[4 * f.skinIdx[i] + 3] = Math.round(f.skinW[i] * 255)
  const tex = new T.DataTexture(pixels, n, n, T.RGBAFormat)
  tex.encoding = T.sRGBEncoding
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  b.sk.material.map = tex
  return b
}
function bodyShader(sh, gain, face) {
  Object.assign(sh.uniforms, { faceMap: face, skinGain: { value: gain } })
  sh.fragmentShader = sh.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
 uniform sampler2D faceMap;

 uniform vec3 skinGain;`,
    )
    .replace(
      '#include <map_fragment>',
      `
 vec4 baseTex=texture2D(map,vUv);
 vec3 skinRGB=clamp(baseTex.rgb*mix(vec3(1.),skinGain,baseTex.a),0.,1.);
 vec4 headTex=texture2D(faceMap,vUv);
 skinRGB=mix(skinRGB,headTex.rgb,headTex.a);
 diffuseColor*=mapTexelToLinear(vec4(skinRGB,1.));`,
    )
}
export async function createAvatarRuntime(H, withTimeout) {
  const T = H.THREE
  const input = {
    face: await json('cc/face.json'),
    det: {},
    async json(path) {
      const j = await json(path),
        m = /h\/h(\d+)\.json$/.exec(path)
      if (m && j.extras?.det) input.det[m[1]] = j.extras.det
      return j
    },
  }
  const p = avatarParts(T, input)
  await withTimeout(p.loadFace(), 30000, '五官')
  input.face = null
  const bodies = new Map(),
    styles = new Map()
  async function styleFor(b, id) {
    if (!id) return null
    const key = b.root.uuid + ':' + id
    if (styles.has(key)) return styles.get(key)
    const gl = await withTimeout(p.loadGLB('cc/h/h' + id + '.json'), 30000, '髮型 ' + id)
    let src
    gl.scene.traverse((o) => {
      if (o.isMesh) src = o
    })
    const g = src.geometry
    p.hairStrand(b, g)
    const style = {
      g,
      normal: limitTexture(src.material.normalMap, 512),
      scale: src.material.normalScale.clone().multiplyScalar(p.HNS),
      det: limitTexture(await withTimeout(p.hairDet(id), 30000, '髮絲'), 512),
      dep: p.hairDepth(b, g),
      gt: p.gradCoord(b, g),
      weights: p.scalpWeights(b, g),
    }
    delete input.det[id]
    styles.set(key, style)
    return style
  }
  function hairFor(b, a) {
    if (!a) return null
    const h = new T.Mesh(
      instanceGeometry(T, a.g, false),
      new T.MeshStandardMaterial({
        roughness: p.HRF,
        normalMap: a.normal,
        normalScale: a.scale,
        side: T.DoubleSide,
      }),
    )
    Object.assign(h.userData, { dep: a.dep, gt: a.gt, det: a.det, vivid: p.vivid() })
    p.hairTint(h)
    h.material.onBeforeCompile = (sh) => p.hairShade(sh, h)
    h.material.customProgramCacheKey = () => (a.g.attributes._aux ? 'mpHairAO' : 'mpHair')
    h.onBeforeRender = (renderer, scene, cam) => {
      const u = h.userData.shadeU,
        sun = H.sun
      if (u && sun)
        u.uKey.value
          .copy(sun.position)
          .sub(sun.target.position)
          .normalize()
          .transformDirection(cam.matrixWorldInverse)
    }
    h.matrixAutoUpdate = false
    h.matrix.multiplyMatrices(b.headBind, b.bindMW)
    return h
  }
  function resize(c, size) {
    const { base: b, style, look, face, sk, hairObj } = c
    p.select(look)
    const src = c.size > size ? face.value.image : p.paint({ ...b, scalpW: style?.weights, hairObj })
    const cv = document.createElement('canvas')
    cv.width = cv.height = size
    cv.getContext('2d').drawImage(src, 0, 0, size, size)
    const tex = new T.CanvasTexture(cv)
    tex.flipY = false
    tex.encoding = T.sRGBEncoding
    face.value?.dispose()
    face.value = tex
    c.size = size
    sk.castShadow = sk.receiveShadow = size === 512
    if (hairObj) hairObj.castShadow = size === 512
  }
  async function build(code, size) {
    const look = decode(code, p.DEF),
      sex = look.sex
    if (!bodies.has(sex)) bodies.set(sex, atlas(T, await withTimeout(p.prepare(sex), 30000, '底模 ' + sex)))
    const b = bodies.get(sex),
      style = await styleFor(b, p.select(look))
    p.select(look)
    const root = T.SkeletonUtils.clone(b.root)
    let sk, head
    root.traverse((o) => {
      if (o.isSkinnedMesh) sk = o
      if (o.isBone && /Head$/.test(o.name)) head = o
      if (o.isBone && /Shoulder$/.test(o.name)) o.position.x *= look.shoulder
    })
    root.scale.setScalar(look.height)
    head.scale.setScalar((look.head * p.HEADK * p.RF) / b.H.r)
    sk.geometry = instanceGeometry(T, b.sk.geometry, true)
    sk.material = b.sk.material.clone()
    const face = { value: null },
      gain = new T.Vector3().fromArray(p.skin().map((v, i) => v / b.face.ref[i]))
    sk.material.onBeforeCompile = (sh) => bodyShader(sh, gain, face)
    p.deform({ ...b, sk })
    const hairObj = hairFor(b, style)
    if (hairObj) head.add(hairObj)
    H.ccSRGB(root)
    const c = { base: b, look, style, sk, root, hairObj, face, api: { C: { hairObj } } }
    resize(c, size)
    return c
  }
  function dispose(c) {
    c.face.value.dispose()
    release(c.sk, true)
    release(c.hairObj, false)
  }
  return { build, resize, dispose }
}
