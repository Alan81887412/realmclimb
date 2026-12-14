// 離線測試頁。沿用全域 THREE、GLTFLoader、MeshoptDecoder 及地圖的 gate。
const renderer = new THREE.WebGLRenderer({ preserveDrawingBuffer: true })
const gl = renderer.getContext()
const readers = {}
function reader(profile) {
  if (readers[profile]) return readers[profile]
  const k = new KTX.KTX2Loader().setTranscoderPath('/basis/').setWorkerLimit(1).detectSupport(renderer)
  const caps = k.basisLoader.workerConfig
  const allowed =
    profile === 'mobile'
      ? ['astcSupported', 'etc2Supported']
      : profile === 'bc7'
        ? ['bptcSupported']
        : ['dxtSupported']
  for (const key in caps) {
    if (!allowed.includes(key)) caps[key] = false
    else if (!caps[key]) throw Error('缺少 ' + key)
  }
  return (readers[profile] = k)
}
function deadline(promise, ms = 15000) {
  let timer
  return Promise.race([
    promise,
    new Promise((_, fail) => {
      timer = setTimeout(() => fail(Error('逾時')), ms)
    }),
  ]).finally(() => clearTimeout(timer))
}
async function decode([path, profile, repeat, timingOnly]) {
  const k = reader(profile)
  const data = await (await fetch(path)).arrayBuffer()
  const times = []
  let texture
  for (let i = 0; i < repeat; i++) {
    const buf = data.slice(0)
    const start = performance.now()
    texture = await deadline(new Promise((ok, no) => k.parse(buf, ok, no)))
    times.push(performance.now() - start)
    if (i + 1 < repeat) texture.dispose()
  }
  const { width: w, height: h } = texture.image
  const formats = new Map([
    [THREE.RGB_ETC2_Format, 'ETC2'],
    [THREE.RGBA_ASTC_4x4_Format, 'ASTC'],
    [THREE.RGB_S3TC_DXT1_Format, 'BC1'],
    [THREE.RGBA_BPTC_Format, 'BC7'],
  ])
  const format = formats.get(texture.format)
  if (!format) throw Error('意外格式 ' + texture.format)
  const bytes = texture.mipmaps.reduce((n, m) => n + m.data.byteLength, 0)
  if (timingOnly) {
    texture.dispose()
    return { times, format, bytes }
  }
  // 固定第零層，逐像素讀回，原始數值不做色彩轉換。
  texture.encoding = THREE.LinearEncoding
  texture.minFilter = texture.magFilter = THREE.NearestFilter
  texture.needsUpdate = true
  renderer.setSize(w, h)
  const scene = new THREE.Scene(),
    camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2)
  camera.position.z = 1
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: texture }))
  scene.add(quad)
  renderer.render(scene, camera)
  const pixels = new Uint8Array(w * h * 4)
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
  const error = gl.getError()
  if (error) throw Error('WebGL ' + error)
  const resp = await fetch('/pixels', { method: 'POST', body: pixels })
  if (!resp.ok) throw Error(resp.status)
  quad.geometry.dispose()
  quad.material.dispose()
  texture.dispose()
  return { times, format, bytes }
}
// 只變更此次解析用的副本。保留 texture.source，圖檔類型不可沿用 image/jpeg。
async function model([name, slot, path, profile = 'mobile', low = null]) {
  const k = profile === 'off' ? null : profile === 'hang' ? { load() {} } : reader(profile)
  const doc = await (await fetch('/' + name)).json()
  const base = '/' + name.slice(0, name.lastIndexOf('/') + 1)
  const loader = new THREE.GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(k)
  const parse = (j, ms) =>
    deadline(new Promise((ok, no) => loader.parse(JSON.stringify(j), base, ok, no)), ms)
  if (!path) return (await parse(doc)).scene
  const j = JSON.parse(JSON.stringify(doc))
  const ext = 'KHR_texture_basisu'
  j.extensionsUsed = [...new Set([...(j.extensionsUsed || []), ext])]
  const t = j.textures[slot]
  t.extensions = { ...t.extensions, [ext]: { source: j.images.length } }
  j.images.push({ uri: '../run/' + path, mimeType: 'image/ktx2' })
  try {
    return (await parse(j, profile === 'hang' ? 100 : 15000)).scene
  } catch (e) {
    const reduced = low && lowDoc(name, doc, low)
    const original = (await (reduced ? parse(reduced).catch(() => parse(doc)) : parse(doc))).scene
    original.userData.failed = String(e)
    return original
  }
}
async function view([spec, poses, size]) {
  const root = await gate(() => model(spec), spec[0])
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x303744)
  scene.add(root, new THREE.AmbientLight(0xffffff, 0.45))
  const sun = new THREE.DirectionalLight(0xfff5e6, 0.75)
  sun.position.set(4, 6, 6)
  scene.add(sun)
  const formats = []
  root.traverse((o) => {
    if (!o.isMesh) return
    const s = o.material
    const m = new THREE.MeshPhongMaterial({
      map: s.map,
      normalMap: s.normalMap,
      specular: 0x000000,
      shininess: 0,
    })
    for (const t of [m.map, m.normalMap])
      if (t) {
        t.encoding = THREE.LinearEncoding
        t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy())
        if (t.isCompressedTexture) formats.push(t.format)
      }
    o.geometry.deleteAttribute('tangent')
    o.material = m
  })
  if (spec[2] && (!formats.length || root.userData.failed))
    throw Error('未載入指定壓縮圖 ' + root.userData.failed)
  root.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(root),
    center = box.getCenter(new THREE.Vector3()),
    span = box.getSize(new THREE.Vector3())
  const h = span.y
  renderer.setSize(size, size)
  const images = []
  for (const [az, x, y, z, zoom] of poses) {
    const target = center.clone().add(new THREE.Vector3(x, y, z).multiplyScalar(h))
    const a = (az * Math.PI) / 180,
      d = (h * zoom) / 2
    const c = new THREE.OrthographicCamera(-d, d, d, -d, 0.001 * h, 30 * h)
    c.position.copy(target).add(new THREE.Vector3(Math.sin(a), 0, Math.cos(a)).multiplyScalar(10 * h))
    c.lookAt(target)
    renderer.render(scene, c)
    if (gl.getError()) throw Error('近景繪製失敗')
    images.push(renderer.domElement.toDataURL())
  }
  root.traverse((o) => {
    if (!o.isMesh) return
    o.geometry.dispose()
    o.material.map?.dispose()
    o.material.normalMap?.dispose()
    o.material.dispose()
  })
  return { images, formats, span: span.toArray() }
}

// 輸出真正 glTF 的同鏡位近景，只有指定貼圖不同。
async function grid(samples) {
  const size = 320
  const sheet = document.createElement('canvas')
  sheet.width = size * 3
  sheet.height = size * samples.length
  const ctx = sheet.getContext('2d')
  for (const [y, [id, r, pose]] of samples.entries()) {
    for (const [x, codec] of [null, 'etc', 'uastc'].entries()) {
      const result = await view([
        [r.model, r.texture, codec ? id + '.' + codec + '.ktx2' : null],
        [pose],
        size,
      ])
      const image = new Image()
      image.src = result.images[0]
      await image.decode()
      ctx.drawImage(image, x * size, y * size)
    }
  }
  return sheet.toDataURL()
}

// 六格全部占滿後再排兩件，模擬找不到圖、無回呼、裝置不支援及 low 也失敗。
async function stress([name, slot, id]) {
  const low = await (await fetch('/m/low/index.json')).json()
  const bad = { [name]: { [slot]: 'low/no-file.jpg' } }
  const cases = [
    [id + '.etc.ktx2'],
    [id + '.uastc.ktx2'],
    ['missing.ktx2', 'mobile', low],
    ['missing.ktx2', 'mobile', bad],
    [id + '.etc.ktx2', 'hang', low],
    [id + '.etc.ktx2', 'off'],
    [id + '.etc.ktx2', 'desktop'],
    [null],
  ]
  const jobs = cases.map((args, i) =>
    gate(async () => {
      const root = await model([name, slot, ...args])
      let map
      root.traverse((o) => {
        if (o.isMesh) map = o.material.map
      })
      return [map.format, map.image.width, !!root.userData.failed]
    }, 'test' + i),
  )
  const before = __gate()
  const results = await deadline(Promise.all(jobs), 45000)
  await new Promise((ok) => setTimeout(ok, 0))
  return { before, results, after: __gate() }
}
