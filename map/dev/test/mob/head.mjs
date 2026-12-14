// 依靜姿主權重分離頭（含耳、下顎、獠牙與鬍鬚）和身體。略過相接的頸環。
// 靜姿建一次空間樹，逐格用變形三角面更新包圍盒。邊與面雙向測試。
export function headCheck(T, skin, vertices, boar) {
  const idx = skin.geometry.index.array,
    head = [],
    body = [],
    detail = []
  const points = vertices.map((v) => {
    const name = v.weights.reduce((a, b) => (a.w > b.w ? a : b)).bone.name
    v.bind = v.p.clone()
    // 用空間範圍補足無獨立耳骨、鬍鬚骨的模型。
    v.detail = v.bind.z > (boar ? 0.5 : 0.28) && !/^(front|clavicle)/.test(name)
    v.part = /^(head|ear|jaw|neck1)/.test(name) ? 1 : /^neck/.test(name) ? 0 : 2
    return v
  })
  for (let i = 0; i < idx.length; i += 3) {
    const p = [points[idx[i]], points[idx[i + 1]], points[idx[i + 2]]]
    if (p.some((v) => v.detail))
      detail.push({ p: p.map((v) => v.p), bind: p.map((v) => v.bind), box: new T.Box3(), id: i })
    if (p.every((v) => v.part === p[0].part) && p[0].part) {
      const tri = { p: p.map((v) => v.p), box: new T.Box3(), id: i }
      if (p[0].part === 1) head.push(tri)
      else body.push(tri)
    }
  }

  const ray = new T.Ray(),
    out = new T.Vector3()
  function cross(a, b) {
    for (let k = 0; k < 3; k++) {
      ray.origin.copy(a[k])
      ray.direction.subVectors(a[(k + 1) % 3], a[k])
      const d = ray.direction.lengthSq()
      if (d && ray.intersectTriangle(b[0], b[1], b[2], false, out) && ray.origin.distanceToSquared(out) < d)
        return true
    }
    return false
  }
  function tree(arr) {
    if (!arr.length) throw Error('空的頭部或軀幹區域')
    if (arr.length === 1) return arr[0]
    const box = new T.Box3()
    for (const f of arr) box.union(f.box.setFromPoints(f.p))
    const d = box.getSize(new T.Vector3()),
      axis = d.x > d.y && d.x > d.z ? 'x' : d.y > d.z ? 'y' : 'z'
    arr.sort((a, b) => a.box.min[axis] - b.box.min[axis])
    const n = arr.length >> 1
    return { a: tree(arr.slice(0, n)), b: tree(arr.slice(n)), box }
  }
  function refit(t) {
    if (t.p) return t.box.setFromPoints(t.p)
    return t.box.copy(refit(t.a)).union(refit(t.b))
  }
  function hits(x, y) {
    if (!x.box.intersectsBox(y.box)) return 0
    if (x.p && y.p) {
      if (x.bind) {
        if (x.id >= y.id) return 0
        // 略過共邊、共頂點與接縫的重複點。
        for (const m of x.bind) for (const n of y.bind) if (m.distanceToSquared(n) < 1e-8) return 0
      }
      if (!(cross(x.p, y.p) || cross(y.p, x.p))) return 0
      return 1
    }
    if (!x.p) return hits(y, x.a) + hits(y, x.b)
    return hits(x, y.a) + hits(x, y.b)
  }
  return {
    head: head.length,
    body: body.length,
    detail: detail.length,
    inside() {
      const d = tree(detail)

      return () => {
        refit(d)
        return hits(d, d)
      }
    },
    init() {
      const a = tree(head),
        b = tree(body)
      return () => {
        refit(a)
        refit(b)
        return hits(a, b)
      }
    },
  }
}
