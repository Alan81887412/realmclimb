// 只替換本機身體的三角形索引。位置、膚色、動畫、骨架與手上物件仍由原模型更新。
function armGeometry(THREE, mesh) {
  const src = mesh.geometry
  const { skinIndex: ids, skinWeight: weights } = src.attributes
  if (!ids || !weights || !mesh.skeleton) return null
  const arm = mesh.skeleton.bones.map((b) => /(Left|Right)(Arm|ForeArm|Hand)/i.test(b.name))
  const keep = new Uint8Array(ids.count)
  for (let v = 0; v < ids.count; v++) {
    let sum = 0,
      a = 0
    for (let j = 0; j < 4; j++) {
      const w = weights.array[v * 4 + j]
      sum += w
      if (arm[ids.array[v * 4 + j]]) a += w
    }
    keep[v] = a > sum * 0.35
  }
  const index = src.index?.array
  const dst = new THREE.BufferGeometry(),
    out = []
  for (const g of src.groups.length
    ? src.groups
    : [{ start: 0, count: index?.length ?? ids.count, materialIndex: 0 }]) {
    const start = out.length
    for (let i = g.start; i < g.start + g.count; i += 3) {
      const a = index ? index[i] : i,
        b = index ? index[i + 1] : i + 1,
        c = index ? index[i + 2] : i + 2
      if (keep[a] && keep[b] && keep[c]) out.push(a, b, c)
    }
    if (out.length > start) dst.addGroup(start, out.length - start, g.materialIndex)
  }
  if (!out.length) return null
  for (const name in src.attributes) dst.setAttribute(name, src.attributes[name])
  dst.morphAttributes = src.morphAttributes
  dst.morphTargetsRelative = src.morphTargetsRelative
  dst.setIndex(out)
  return dst
}

export function firstPerson(THREE) {
  const changes = []
  function restore() {
    for (const [mesh, original, visible] of changes) {
      if (mesh.geometry !== original) mesh.geometry.dispose()
      mesh.geometry = original
      mesh.visible = visible
    }
    changes.length = 0
  }
  function apply(root, sword) {
    restore()
    root?.traverse((m) => {
      if (!m.isMesh) return
      for (let o = m; o; o = o.parent) if (o === sword) return
      const arms = armGeometry(THREE, m)
      changes.push([m, m.geometry, m.visible])
      if (arms) m.geometry = arms
      else m.visible = false
    })
  }
  // 玩家腳下的預警圈可能在視錐下方，另提示附近正在蓄勢的招式及方向。
  const cue = document.createElement('div')
  cue.id = 'rcThreat'
  cue.style.cssText =
    'position:fixed;top:63%;left:50%;transform:translateX(-50%);z-index:8;pointer-events:none;color:#ffda91;background:#471708da;border:1px solid #ffad58;padding:4px 14px;border-radius:6px'
  cue.hidden = true
  document.body.append(cue)
  const arrows = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖']
  let name = '',
    direction = -1
  function warn(mobs, player, yaw) {
    let near = null,
      best = 14
    for (const m of mobs) {
      if (m.hide || m.cb?.st !== 'wind' || !m.cb.moves[m.cb.mv]) continue
      const d = Math.hypot(m.X - player.X, m.Y - player.Y)
      if (d < best) {
        best = d
        near = m
      }
    }
    if (!near) {
      if (!cue.hidden) cue.hidden = true
      return
    }
    const dir = Math.round(((Math.atan2(near.X - player.X, near.Y - player.Y) - yaw) * 4) / Math.PI) & 7
    const move = near.cb.moves[near.cb.mv].name
    if (cue.hidden || move !== name || dir !== direction) {
      name = move
      direction = dir
      cue.textContent = arrows[dir] + '　' + move
      cue.hidden = false
    }
  }
  return {
    apply,
    restore,
    warn,
    clear() {
      cue.hidden = true
    },
  }
}
