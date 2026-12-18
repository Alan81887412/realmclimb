// 非正式站和離線測試保留原本的查詢版本章。
const assetPath = globalThis.rcVersioned ?? (path => path)
// r128 GLTFLoader 的自訂 handler。僅改清單內的 JPEG，模型及 UV 不變。
export async function install(T, renderer, loader, report, request = fetch) {
  const has = (name) => renderer.extensions.has('WEBGL_compressed_texture_' + name)
  const format = has('s3tc')
    ? T.RGB_S3TC_DXT1_Format
    : has('etc')
      ? T.RGB_ETC2_Format
      : has('etc1')
        ? T.RGB_ETC1_Format
        : null
  if (!format || !window.Worker) return null
  const base = new URL('../../m/ktx/', import.meta.url)
  const res = await request(new URL('index.json', base), { signal: AbortSignal.timeout(12000) })
  if (!res.ok) throw Error('KTX2 index ' + res.status)
  const files = await res.json(),
    pending = new Map(),
    jpeg = new T.TextureLoader()
  const worker = new Worker(new URL(assetPath('./basis/worker.js?v=9d05f8e526'), import.meta.url))
  let seq = 0,
    broken = false
  function stop() {
    broken = true
    worker.terminate()
    for (const entry of pending.values()) entry.reject(Error('Basis worker'))
    pending.clear()
  }
  worker.onerror = stop
  worker.onmessage = ({ data }) => {
    const entry = pending.get(data.id)
    if (!entry) return
    pending.delete(data.id)
    if (data.error) entry.reject(Error(data.error))
    else entry.resolve(data)
  }
  async function load(key) {
    if (broken) throw Error('worker unavailable')
    const response = await request(new URL(key + '.ktx2', base), { signal: AbortSignal.timeout(20000) })
    if (!response.ok) throw Error('KTX2 ' + response.status)
    const buffer = await response.arrayBuffer()
    if (broken) throw Error('worker unavailable')
    const { width, height, mips } = await new Promise((resolve, reject) => {
      const id = ++seq,
        timer = setTimeout(stop, 20000)
      pending.set(id, {
        resolve: (x) => {
          clearTimeout(timer)
          resolve(x)
        },
        reject: (e) => {
          clearTimeout(timer)
          reject(e)
        },
      })
      worker.postMessage({ id, buffer, target: format === T.RGB_S3TC_DXT1_Format ? 2 : 0 }, [buffer])
    })
    const texture = new T.CompressedTexture(mips, width, height, format)
    texture.needsUpdate = true
    return texture
  }
  const suffix = /\?rc83=([a-f0-9]{16})$/
  loader.manager.addHandler(suffix, {
    load(url, ok, progress, error) {
      load(url.match(suffix)[1]).then(
        (t) => {
          report(true)
          ok(t)
        },
        () => {
          request(url.replace(suffix, ''))
            .then((r) => r.blob())
            .then((blob) => {
              const src = URL.createObjectURL(blob)
              jpeg.load(
                src,
                (t) => {
                  URL.revokeObjectURL(src)
                  report(false, t.image.width * t.image.height)
                  ok(t)
                },
                progress,
                (e) => {
                  URL.revokeObjectURL(src)
                  error(e)
                },
              )
            })
            .catch(error)
        },
      )
    },
  })
  const pack = (doc, path) => {
    if (path !== 'm/' && path !== 'm/hq/') return JSON.stringify(doc)
    const j = typeof doc === 'string' ? JSON.parse(doc) : { ...doc, images: doc.images?.map(im => ({ ...im })) }
    for (const image of j.images || []) {
      const key = files[path.slice(2) + image.uri]
      if (!key) continue
      image.uri += '?rc83=' + key
      image.mimeType = 'image/ktx2'
    }
    return JSON.stringify(j)
  }
  pack.url = (path, uri) => {
    const key = files[path.slice(2) + uri]
    return path + uri + (key ? '?rc83=' + key : '')
  }
  return pack
}
