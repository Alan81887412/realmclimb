([sp, bind]) => {
  const d = __dbg,
    T = d.THREE
  // 僅在獨立測試分頁將整數權重換回浮點，避免 r128 的 boneTransform 直接讀到 255。
  const m = d.MOBS.find((o) => o.sp === sp),
    c = m.cb,
    r = m.rig,
    skin = r.skin,
    v = new T.Vector3(),
    out = {}
  // 原 GLTF 局部位移逐項完全相等，另驗世界長度，避免父骨縮放造成隱性拉伸。
  const k = m.g.scale.x
  const legs = Object.entries(bind).map(([name, xyz]) => [m.g.getObjectByName(name), new T.Vector3(...xyz)])
  const parent = new T.Vector3()
  let frames = 0
  const N = skin.geometry.attributes.position.count
  const weight = skin.geometry.attributes.skinWeight
  if (weight.normalized)
    skin.geometry.setAttribute(
      'skinWeight',
      new T.BufferAttribute(
        Float32Array.from(weight.array, (w) => w / (weight.array.BYTES_PER_ELEMENT === 1 ? 255 : 65535)),
        4,
      ),
    )
  const runs = ['idle', 'walk', 'run', ...Object.keys(c.moves), c.hitL, c.hitH, ...new Set(c.death)]
  for (const slope of [0, 0.26, -0.27]) {
    const ha = (x, z) => 5 + slope * (z * 0.8 + x * 0.6)
    for (const n of runs) {
      const M = c.moves[n],
        one = !M && !['idle', 'walk', 'run'].includes(n),
        death = c.death.includes(n)
      const f = M ? M.wind + M.strike + M.recover : one ? r.duration(n) : 1.2
      const speed = n === 'walk' ? 1.25 : n === 'run' ? c.speed : 0
      let lo = Infinity,
        hi = -Infinity,
        at = 0,
        vid = 0
      m.g.visible = true
      m.head = Math.PI
      m.y = 5
      r.ha = ha
      r.floor = ha
      c.lx = 600
      c.ly = 542
      m.va = speed
      r.px_ = null
      r.mob?.reset()
      r.gait.reset()
      r.mode = null
      r.os = null
      r.last = null
      r.lt = 0
      c.mv = M ? n : null
      c.wind = M?.wind
      c.rec = M?.recover
      c.sink = c.lift = 0
      m.la = n === 'wolf_snap' ? { once: true, n } : one ? { once: true, n } : null
      for (let i = 0; i <= 30 * f; i++) {
        const t = i / 30
        // 線型、飛撲以 8 m 測試落點或招式實際行程推進。
        const travel =
          speed * t +
          (M
            ? (M.dash || (M.shape === 'leap' ? 8 : 0)) * Math.max(0, Math.min(1, (t - M.wind) / M.strike))
            : 0)
        m.X = 600
        m.Y = 550 - travel
        c.st = M
          ? t < M.wind
            ? 'wind'
            : t < M.wind + M.strike
              ? 'strike'
              : 'recover'
          : death
            ? 'dead'
            : one
              ? 'stag'
              : 'chase'
        c.t = t - (c.st === 'strike' ? M.wind : c.st === 'recover' ? M.wind + M.strike : 0)
        m.g.rotation.set(Math.atan(-slope * 0.8), 0, Math.atan(slope * 0.6), 'YXZ')
        m.g.position.set(0, ha(0, travel), travel)
        m.y = m.g.position.y
        d.wolfDrive(m, 1 / 30, 3)
        m.g.updateMatrixWorld(true)
        frames++
        for (const [bone, rest] of legs) {
          const length = v.setFromMatrixPosition(bone.matrixWorld)
            .distanceTo(parent.setFromMatrixPosition(bone.parent.matrixWorld))
          if (!bone.position.equals(rest) || Math.abs(length - rest.length() * k) > 1e-10)
            throw Error(n + ' 第 ' + i + ' 格 ' + bone.name + ' 骨長不符 ' + length + '/' + rest.length() * k)
        }
        let low = 99,
          j0
        for (let j = 0; j < N; j++) {
          skin.boneTransform(j, v).applyMatrix4(skin.matrixWorld)
          const delta = v.y - ha(v.x, v.z)
          if (delta < low) {
            low = delta
            j0 = j
          }
        }
        if (!Number.isFinite(low) || low === 99) throw Error('無效姿勢 ' + sp + n + i)
        if (low < lo) {
          lo = low
          at = i
          vid = j0
        }
        if (c.st !== 'strike' && n !== 'run') hi = Math.max(hi, low)
      }
      out[n + ' ' + slope] = [
        +(lo * 100).toFixed(2),
        Number.isFinite(hi) ? +(hi * 100).toFixed(2) : null,
        at,
        vid,
      ]
    }
  }
  return [out, frames]
}
