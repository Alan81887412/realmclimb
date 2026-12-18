// T172。對同一條邊的兩面做相同分割，避免長邊細分留下 T 形裂縫。
// 超高挑最長的 1/4 邊，極限分割全部。每條被分割的邊讓每個鄰面多一面。
export function refine({ position: p, normal: n, uv, index, full }) {
  const count = p.length / 3
  const next = (i) => (i % 3 === 2 ? i - 2 : i + 1)
  function length2(a, b) {
    const x = p[3 * a] - p[3 * b],
      y = p[3 * a + 1] - p[3 * b + 1],
      z = p[3 * a + 2] - p[3 * b + 2]
    return x * x + y * y + z * z
  }
  let threshold = 0
  if (!full) {
    const lengths = new Float32Array(index.length)
    for (let i = 0; i < index.length; i++) lengths[i] = length2(index[i], index[next(i)])
    lengths.sort()
    threshold = lengths[Math.floor(lengths.length * 0.75)]
  }
  // 分離的 UV 島與硬邊可能共用空間座標但法線不同。這些點保留直邊，不把接縫拉開。
  const seam = new Uint8Array(count),
    points = new Map()
  for (let i = 0; i < count; i++) {
    const key = p[3 * i] + ',' + p[3 * i + 1] + ',' + p[3 * i + 2]
    const j = points.get(key)
    if (j === undefined) points.set(key, i)
    else seam[i] = seam[j] = 1
  }
  points.clear()
  const edges = new Map(),
    mid = new Uint32Array(index.length)
  let vertices = count,
    faces = index.length / 3
  for (let i = 0; i < index.length; i++) {
    const a = index[i],
      b = index[next(i)]
    if (!full && Math.fround(length2(a, b)) < threshold) continue
    const key = Math.min(a, b) * count + Math.max(a, b)
    if (!edges.has(key)) edges.set(key, vertices++)
    mid[i] = edges.get(key)
    faces++
  }
  // 狹長三角形只按邊長限制仍可能翻面。用所有鄰面最短的高再限幅，
  // 即使一個三角形的三個中點同時移動，也保留原來的朝向。
  const margin = new Float32Array(vertices - count).fill(Infinity)
  for (let i = 0; i < index.length; i += 3) {
    if (!(mid[i] || mid[i + 1] || mid[i + 2])) continue
    const a = index[i] * 3,
      b = index[i + 1] * 3,
      c = index[i + 2] * 3
    const x = p[b] - p[a],
      y = p[b + 1] - p[a + 1],
      z = p[b + 2] - p[a + 2]
    const u = p[c] - p[a],
      v = p[c + 1] - p[a + 1],
      w = p[c + 2] - p[a + 2]
    const cross = Math.hypot(y * w - z * v, z * u - x * w, x * v - y * u)
    const longest = Math.sqrt(
      Math.max(
        length2(index[i], index[i + 1]),
        length2(index[i + 1], index[i + 2]),
        length2(index[i + 2], index[i]),
      ),
    )
    const h = longest ? (0.075 * cross) / longest : 0
    for (let j = i; j < i + 3; j++) if (mid[j]) margin[mid[j] - count] = Math.min(margin[mid[j] - count], h)
  }
  const position = new Float32Array(vertices * 3),
    normal = new Float32Array(vertices * 3)
  const tex = new Float32Array(vertices * 2),
    triangles = new Uint32Array(faces * 3)
  position.set(p)
  normal.set(n)
  tex.set(uv)
  for (const [key, k] of edges) {
    const a = Math.floor(key / count),
      b = key % count,
      i = a * 3,
      j = b * 3
    const dx = p[j] - p[i],
      dy = p[j + 1] - p[i + 1],
      dz = p[j + 2] - p[i + 2]
    const x = n[i] + n[j],
      y = n[i + 1] + n[j + 1],
      z = n[i + 2] + n[j + 2]
    const len = Math.hypot(x, y, z)
    // 兩端切平面投影的曲面中點。只修平滑處，位移限制為邊長 4%，避免薄葉、屋簷膨脹。
    const u = dx * n[i] + dy * n[i + 1] + dz * n[i + 2],
      v = dx * n[j] + dy * n[j + 1] + dz * n[j + 2]
    const limit = Math.min(margin[k - count], 0.04 * Math.hypot(dx, dy, dz))
    const bend =
      seam[a] || seam[b] || len < 1.9 ? 0 : Math.min(0.125, limit / (Math.hypot(u, v) * 1.414214 || 1))
    for (let c = 0; c < 3; c++) {
      position[k * 3 + c] = (p[i + c] + p[j + c]) * 0.5 + bend * (v * n[j + c] - u * n[i + c])
      normal[k * 3 + c] = len > 1e-6 ? (n[i + c] + n[j + c]) / len : n[i + c]
    }
    tex[k * 2] = (uv[2 * a] + uv[2 * b]) * 0.5
    tex[k * 2 + 1] = (uv[2 * a + 1] + uv[2 * b + 1]) * 0.5
  }
  let t = 0
  function emit(a, b, c) {
    triangles[t++] = a
    triangles[t++] = b
    triangles[t++] = c
  }
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i],
      b = index[i + 1],
      c = index[i + 2],
      x = mid[i],
      y = mid[i + 1],
      z = mid[i + 2]
    if (x && y && z) {
      emit(a, x, z)
      emit(x, b, y)
      emit(z, y, c)
      emit(x, y, z)
    } else if (!x && !y && !z) emit(a, b, c)
    else {
      // 旋轉到第一條邊有中點、第三條邊沒有中點，保持原繞序。
      const j = x && !z ? i : y && !x ? i + 1 : i + 2
      const A = index[j],
        B = index[next(j)],
        C = index[next(next(j))],
        M = mid[j],
        N = mid[next(j)]
      emit(A, M, C)
      if (N) {
        emit(M, B, N)
        emit(M, N, C)
      } else emit(M, B, C)
    }
  }
  return { position, normal, uv: tex, index: triangles }
}

function runWorker() {
  self.onmessage = ({ data }) => {
    const result = refine(data)
    self.postMessage(
      result,
      Object.values(result).map((a) => a.buffer),
    )
  }
}

// r128 的 getX 等會直接讀取整數，須自行還原正規化及交錯屬性。
function unpack(a) {
  const out = new Float32Array(a.count * a.itemSize)
  const scale = !a.normalized
    ? 1
    : a.array instanceof Int16Array
      ? 32767
      : a.array instanceof Uint16Array
        ? 65535
        : a.array instanceof Int8Array
          ? 127
          : 255
  for (let i = 0, k = 0; i < a.count; i++) {
    out[k++] = Math.max(a.normalized ? -1 : -Infinity, a.getX(i) / scale)
    out[k++] = Math.max(a.normalized ? -1 : -Infinity, a.getY(i) / scale)
    if (a.itemSize === 3) out[k++] = Math.max(a.normalized ? -1 : -Infinity, a.getZ(i) / scale)
  }
  return out
}

// 一次只送一款到背景執行緒。只轉移複本，不會清空目前正在畫的陣列。
export function createRefiner(T, track, changed) {
  const sources = new Map(),
    meshes = new Map(),
    wrappers = new WeakMap()
  let selected,
    worker,
    tail = Promise.resolve(),
    idle
  function compute(g, level) {
    return new Promise((resolve, reject) => {
      clearTimeout(idle)
      // 模組已在主執行緒快取。短期工作者直接共用同一份原始碼，閒置後不必再請求。
      if (!worker) {
        const blob = new Blob([refine.toString(), '\n(', runWorker.toString(), ')()'], {
          type: 'text/javascript',
        })
        const url = URL.createObjectURL(blob)
        try {
          worker = new Worker(url)
        } finally {
          URL.revokeObjectURL(url)
        }
      }
      const fail = () => {
        clearTimeout(timer)
        worker.terminate()
        worker = null
        reject(Error('背景細分失敗'))
      }
      const timer = setTimeout(fail, 60000)
      worker.onerror = worker.onmessageerror = fail
      worker.onmessage = (e) => {
        clearTimeout(timer)
        worker.onmessage = worker.onerror = worker.onmessageerror = null
        idle = setTimeout(() => {
          worker.terminate()
          worker = null
        }, 3000)
        resolve(e.data)
      }
      try {
        const data = { index: g.index.array.slice() }
        for (const key of ['position', 'normal', 'uv']) data[key] = unpack(g.attributes[key])
        worker.postMessage(
          { ...data, full: level === 'extreme' },
          Object.values(data).map((a) => a.buffer),
        )
      } catch {
        fail()
      }
    })
  }
  function install(mesh, s) {
    const variant = s.levels[selected]
    let g = s.original
    if (variant) {
      if (!s.geometry[selected]) {
        const geo = new T.BufferGeometry()
        for (const k of ['position', 'normal', 'uv']) geo.setAttribute(k, variant[k])
        geo.setIndex(variant.index)
        const cut = g.attributes.detailCut
        if (cut) geo.setAttribute('detailCut', cut)
        s.geometry[selected] = geo
      }
      g = s.geometry[selected]
    }
    if (mesh.geometry !== g) {
      mesh.geometry.dispose()
      mesh.geometry = g
      changed(s.lod)
    }
  }
  function request(s, retryFailed = false) {
    const level = selected
    if (!level || (level in s.levels && !(retryFailed && s.levels[level] === false))) return
    const retry = s.levels[level] === false
    s.levels[level] = null
    const task = tail
      .then(() => compute(s.original, level))
      .then((result) => {
        const attrs = {}
        for (const k in result)
          attrs[k] = new T.BufferAttribute(result[k], k === 'index' ? 1 : k === 'uv' ? 2 : 3)
        s.levels[level] = attrs
        if (selected === level) for (const [m, rec] of meshes) if (rec.levels === s.levels) install(m, rec)
      })
    tail = track(task, retry).catch((e) => {
      s.levels[level] = false
      console.warn('細分失敗，沿用高模', e)
    })
  }
  return {
    attach(m, lod) {
      if (meshes.has(m)) return
      const g = m.geometry
      if (!sources.has(g.index)) sources.set(g.index, Object.create(null))
      if (!wrappers.has(g)) wrappers.set(g, {})
      const s = { original: g, levels: sources.get(g.index), geometry: wrappers.get(g), lod }
      meshes.set(m, s)
      request(s)
      install(m, s)
    },
    get failed() {
      let count = 0
      if (selected) for (const levels of sources.values()) if (levels[selected] === false) count++
      return count
    },
    select(level, retryFailed = false) {
      retryFailed ||= level !== selected
      selected = level
      for (const [m, s] of meshes) {
        request(s, retryFailed)
        install(m, s)
      }
    },
  }
}
