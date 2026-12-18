// 不含下載。用正式 meshopt Worker 和 r128，隔離幾何與材質的變因。
async function setup183() {
  const T = THREE
  const loader = new T.GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const { installWorkers } = await import('/dev/render/mesh_workers.mjs')
  const { decodeNear } = await import('/dev/render/hqx.mjs')
  await MeshoptDecoder.ready
  installWorkers(loader, MeshoptDecoder)
  const gl = new T.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true })
  gl.setSize(384, 384)
  const mat = new T.MeshNormalMaterial({ side: T.DoubleSide })
  const ctx = new OfflineAudioContext(2, 1, 44100)
  const canvas = document.createElement('canvas'),
    paint = canvas.getContext('2d', { willReadFrequently: true })
  async function image(data) {
    const blob = new Blob([data], { type: 'image/jpeg' })
    const t = performance.now(),
      bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none' }),
      ms = performance.now() - t
    canvas.width = bmp.width
    canvas.height = bmp.height
    paint.drawImage(bmp, 0, 0)
    bmp.close()
    const pixels = paint.getImageData(0, 0, canvas.width, canvas.height).data
    return { ms, pixels, live: pixels.length }
  }
  async function music(data) {
    const t = performance.now(),
      buf = await ctx.decodeAudioData(data),
      ms = performance.now() - t
    const pcm = new Float32Array(buf.length * buf.numberOfChannels)
    for (let i = 0; i < buf.numberOfChannels; i++)
      buf.copyFromChannel(pcm.subarray(i * buf.length, (i + 1) * buf.length), i)
    return { ms, pixels: new Uint8Array(pcm.buffer), live: pcm.byteLength }
  }
  async function model(path, data, doc) {
    let obj
    const url = URL.createObjectURL(new Blob([data]))
    doc.buffers[0].uri = url
    delete doc.images
    delete doc.textures
    delete doc.materials
    delete doc.meshes[0].primitives[0].material
    const t = performance.now()
    try {
      if (path.includes('hqx/')) obj = new T.Mesh(await decodeNear(T, doc, data, new T.Matrix4()), mat)
      else obj = (await new Promise((ok, no) => loader.parse(JSON.stringify(doc), '', ok, no))).scene
    } finally {
      URL.revokeObjectURL(url)
    }
    const ms = performance.now() - t,
      scene = new T.Scene(),
      cam = new T.PerspectiveCamera(42, 1, 0.001, 10000)
    const buffers = new Set()
    obj.traverse((o) => {
      if (!o.isMesh) return
      o.frustumCulled = false
      o.material = mat
      for (const a of [...Object.values(o.geometry.attributes), o.geometry.index]) buffers.add(a.array.buffer)
    })
    const live = [...buffers].reduce((sum, b) => sum + b.byteLength, 0)
    scene.add(obj)
    const p = doc.accessors[doc.meshes[0].primitives[0].attributes.POSITION],
      node = doc.nodes[0]
    const endpoint = (k) =>
      new T.Vector3(...p[k])
        .multiplyScalar(node.scale[0] / (p.normalized ? 32767 : 1))
        .add(new T.Vector3(...node.translation))
    const box = new T.Box3(endpoint('min'), endpoint('max')),
      center = box.getCenter(new T.Vector3())
    cam.position
      .copy(center)
      .add(new T.Vector3(0.7, 0.4, 1.3).multiplyScalar(box.getSize(new T.Vector3()).length()))
    cam.lookAt(center)
    gl.render(scene, cam)
    const pixels = new Uint8Array(384 * 384 * 4),
      g = gl.getContext()
    g.readPixels(0, 0, 384, 384, g.RGBA, g.UNSIGNED_BYTE, pixels)
    const err = g.getError()
    if (err || !pixels.some((x, i) => i % 4 !== 3 && x))
      throw Error(
        '無法讀取幾何 ' +
          path +
          JSON.stringify([
            err,
            gl.info.render,
            cam.position,
            box,
            doc.buffers[0].byteLength,
            pixels.slice(0, 4),
          ]),
      )
    obj.traverse((o) => o.geometry?.dispose())
    return { ms, pixels, live }
  }
  window.measure183 = async (path) => {
    const rows = []
    let first,
      diff = 0
    for (const base of ['/old/', '/new/']) {
      const data = await (await fetch(base + path)).arrayBuffer()
      const doc = path.endsWith('.bin') ? await (await fetch(base + path.slice(0, -3) + 'json')).json() : null
      const r = doc
        ? await model(path, data, doc)
        : path.endsWith('.jpg')
          ? await image(data)
          : await music(data)
      if (first) {
        if (first.length !== r.pixels.length) throw Error(path + ' 長度不同')
        for (let i = 0; i < first.length; i++) if (first[i] !== r.pixels[i]) diff++
      } else first = r.pixels
      rows.push(+r.ms.toFixed(2), r.live)
    }
    return [...rows, first.length, diff]
  }
}
