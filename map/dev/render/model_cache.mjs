// 只處理 stamp 明列的同源模型檔。共用網路中的請求，解碼後不另留記憶體副本。
export async function modelCache(versions) {
  const base = new URL('../../', import.meta.url)
  const name = 'rc-models:' + base.pathname
  const pending = new Map()
  let cache, quotaExceeded = false
  try {
    cache = await Promise.race([caches.open(name), new Promise((resolve) => setTimeout(resolve, 1800))])
  } catch {}
  function key(path) {
    const url = new URL(path, base)
    url.search = '?v=' + versions[path]
    return url.href
  }
  if (cache)
    cache
      .keys()
      .then((keys) => {
        for (const req of keys) {
          const path = new URL(req.url).pathname.slice(base.pathname.length)
          if (!versions[path] || req.url !== key(path)) cache.delete(req).catch(() => {})
        }
      })
      .catch(() => {})
  async function read(path, opts) {
    const url = key(path)
    // 分離的近景描述、量化緩衝與貼圖必須同版。長度相同也可能是舊索引。
    const strict = path.startsWith('g/') || path.startsWith('m/hqx/')
    if (cache)
      try {
        const hit = await cache.match(url)
        if (hit) return await hit.blob()
      } catch {}
    const signal = opts?.signal ?? AbortSignal.timeout?.(45000)
    for (const mode of ['default', 'reload']) {
      const response = await fetch(url, { signal, cache: mode, priority:opts?.priority })
      if (!response.ok) throw Error(path + ' ' + response.status)
      const blob = await response.blob()
      if (!cache && !strict) return blob
      let digest
      try {
        const bytes = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
        digest = Array.from(new Uint8Array(bytes, 0, 8), (x) => x.toString(16).padStart(2, '0')).join('')
      } catch {
        return blob
      }
      // CDN 可能在新鍵回傳舊內容。角色和近景略過 HTTP 快取重試一次，仍不符就讓呼叫端回退。
      if (digest !== versions[path]) {
        if (!strict) return blob
        if (mode === 'reload') throw Error(path + ' 版本不符')
        continue
      }
      if (cache && !quotaExceeded)
        try {
          await cache.put(url, new Response(blob))
        } catch (e) {
          if (e.name === 'QuotaExceededError') quotaExceeded = true
        }
      return blob
    }
  }
  async function request(file, opts) {
    const url = new URL(file, base)
    const path = url.pathname.slice(base.pathname.length)
    if (!url.href.startsWith(base.href) || !versions[path]) return fetch(file, opts)
    if (!pending.has(path))
      pending.set(
        path,
        read(path, opts).finally(() => pending.delete(path)),
      )
    return new Response(await pending.get(path))
  }
  // 轉成短命 blob URL 給 r128 的 FileLoader 和 ImageBitmapLoader。
  // 帶 rc83 的圖由專用 handler 讀 KTX2，不預先下載對應的原圖。
  async function parse(loader, text, path) {
    const j = JSON.parse(text),
      urls = []
    // 保留原材質的來源名稱，換成 blob URL 或 KTX2 後仍能辨識各處木構和信號柱。
    for (const texture of j.textures || []) {
      const uri = j.images?.[texture.source]?.uri
      if (!texture.name && /^(DK1|PL1|BR1|A24|A38L|P5|OT1|OB1|SG1)/.test(uri)) texture.name = uri.split('?')[0]
    }
    const refs = [...(j.buffers || []), ...(j.images || [])].filter((x) => x.uri && versions[path + x.uri])
    const blobs = await Promise.all(refs.map(async (x) => (await request(path + x.uri)).blob()))
    try {
      refs.forEach((x, i) => {
        x.uri = URL.createObjectURL(blobs[i])
        urls.push(x.uri)
      })
      return await new Promise((ok, no) => loader.parse(JSON.stringify(j), path, ok, no))
    } finally {
      for (const url of urls) URL.revokeObjectURL(url)
    }
  }
  // 只把當版描述交給擺設流程。用檔案內容的版本章當索引，不依賴檔案順序。
  function entryText(entries, path) {
    const text = entries?.[versions[path]]
    return typeof text === 'string' ? text : null
  }
  return { request, parse, entryText }
}
