// 建物直接取模型離線烘焙的實心高度區段，和角色碰撞共用轉角、縮放及原點。
// 橋取真實斜板寬，不把走路用的外擴 20 cm 算進來。查詢高度是地圖海拔。
const span = 8
const key = (x, y) => Math.floor(x / span) * 4096 + Math.floor(y / span)
export function roofIndex(columns, walk, at) {
  const cells = new Map(),
    seen = new Set()
  function add(c, r) {
    for (let x = Math.floor((c.x - r) / span); x <= Math.floor((c.x + r) / span); x++)
      for (let y = Math.floor((c.y - r) / span); y <= Math.floor((c.y + r) / span); y++) {
        const k = x * 4096 + y
        if (!cells.has(k)) cells.set(k, [])
        cells.get(k).push(c)
      }
  }
  for (const list of columns.values())
    for (const c of list)
      if (c.mesh && !seen.has(c)) {
        seen.add(c)
        add(c, c.r)
      }
  for (const w of walk) if (w.ta != null && w.tb != null) add(w, Math.hypot(w.hl, w.hw))
  function top(x, y) {
    const list = cells.get(key(x, y))
    let h = -128
    if (list)
      for (let i = 0; i < list.length; i++) {
        const c = list[i]
        if (c.mesh) {
          const o = at(c, x, y)
          if (o === null) continue
          const g = c.g
          for (let j = o; j < o + 2 * g.K; j += 2)
            if (g.d[j + 1] > g.d[j]) h = Math.max(h, c.base + (c.sy * c.ky * g.d[j + 1]) / 255)
        } else {
          const dx = x - c.x,
            dy = y - c.y,
            u = dx * c.c + dy * c.s
          if (Math.abs(u) <= c.hl && Math.abs(dy * c.c - dx * c.s) <= c.hw - (c.pad || 0))
            h = Math.max(h, c.ta + (c.tb - c.ta) * (0.5 + (0.5 * u) / c.hl))
        }
      }
    return h
  }
  function shelter(x, y, h) {
    // 聲音在簷口柔化，正中央無遮擋時仍保留至少一半的雨聲。
    const t = h + 0.12,
      r = 0.22
    return (
      0.5 * (top(x, y) > t) +
      0.125 * ((top(x - r, y) > t) + (top(x + r, y) > t) + (top(x, y - r) > t) + (top(x, y + r) > t))
    )
  }
  return { top, shelter, cells }
}

// 只寫入有屋簷或橋板的八公尺格。雙緩衝分幀準備好後才換原點，避免半張舊圖。
// RG 以公分存高度加 128 m，B、A 保留。材質共用同一張，無 GPU 回讀。
export function atlas(T, u) {
  let tex,
    back,
    n = 0,
    size = 0,
    ix = Infinity,
    iy = Infinity,
    row = 0,
    busy = false
  function update(index, x, y, res, width) {
    if (n !== res) {
      tex?.dispose()
      n = res
      size = width
      back = new Uint8Array(n * n * 4)
      tex = new T.DataTexture(new Uint8Array(back.length), n, n, T.RGBAFormat)
      tex.minFilter = tex.magFilter = T.NearestFilter
      tex.needsUpdate = true
      u.wxRoof.value = tex
      u.wxOrigin.value.z = 0
      ix = Infinity
      busy = false
    }
    const delta = Math.max(Math.abs(x - ix), Math.abs(y - iy))
    if (delta > (busy ? size * 0.35 : size * 0.125)) {
      ix = Math.round(x / 4) * 4
      iy = Math.round(y / 4) * 4
      row = 0
      busy = true
    }
    if (!busy) return
    const deadline = performance.now() + 0.65,
      step = size / n,
      left = ix - size * 0.5,
      base = iy - size * 0.5
    do {
      const y0 = base + (row + 0.5) * step
      let i = row * n * 4
      back.fill(0, i, i + n * 4)
      for (let j = 0; j < n;) {
        const x0 = left + (j + 0.5) * step
        const end = Math.min(n, Math.ceil(((Math.floor(x0 / span) + 1) * span - left) / step - 0.5))
        if (!index.cells.has(key(x0, y0))) {
          j = end
          continue
        }
        for (; j < end; j++) {
          const z = Math.round((128 + index.top(left + (j + 0.5) * step, y0)) * 100)
          back[i + j * 4] = z >> 8
          back[i + j * 4 + 1] = z
        }
      }
      row++
    } while (row < n && performance.now() < deadline)
    if (row === n) {
      const a = tex.image.data
      tex.image.data = back
      back = a
      tex.needsUpdate = true
      u.wxOrigin.value.set(left, base, 1 / size)
      busy = false
    }
  }
  return { update }
}
