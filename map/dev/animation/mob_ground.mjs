// 身體用四個支撐區的平均面。掌墊另取當地法線，階緣不可當成斜坡。
export function mobGround(T, boar, model) {
  const tilt = new T.Quaternion(),
    up = new T.Vector3(0, 1, 0),
    normal = new T.Vector3()
  const half = boar ? 0.323 : 0.15,
    front = boar ? 0.54 : 0.32,
    back = boar ? -0.51 : -0.304
  let ha,
    x,
    z,
    y,
    cs,
    sn,
    slope = 0,
    bank = 0,
    height = 0,
    fresh = true
  function sample(a, b) {
    return ha(x + cs * a + sn * b, z - sn * a + cs * b)
  }
  // 以掌寬掃描階緣，升階提早抬起、降階延後放低。連續面維持原高。
  function support(a, b) {
    const h = sample(a, b),
      lead = sample(a, b + (boar ? 0.32 : 0.48)),
      trail = sample(a, b - 0.2)
    if (lead - h > 0.19) return lead
    if (trail - h > 0.1) return trail
    return h
  }
  const bound = (v) => Math.max(-0.38, Math.min(0.38, v))
  function setup(fn, world, c, s, dt, scale) {
    // 以先前的切平面預測位移造成的高度改變，只平滑殘差，避免下坡時慢半拍。
    const dy = fresh
      ? 0
      : ((world.x - x) * cs - (world.z - z) * sn) * bank + ((world.x - x) * sn + (world.z - z) * cs) * slope
    ha = fn
    x = world.x
    z = world.z
    y = world.y
    cs = c
    sn = s
    const a = support(half, front),
      b = support(-half, front),
      d = support(half, back),
      e = support(-half, back)
    const k = fresh ? 1 : 1 - Math.exp(-dt * 18)
    slope += k * (bound(((a + b - d - e) * 0.5) / (front - back)) - slope)
    bank += k * (bound(((a - b + d - e) * 0.25) / half) - bank)
    const avg = (a + b + d + e) * 0.25 - slope * (front + back) * 0.5
    height += dy
    height = fresh ? avg : height + Math.max(-0.32, Math.min(0.32, avg - height)) * k
    fresh = false
    tilt.setFromUnitVectors(up, normal.set(-bank, 1, -slope).normalize())
    model.position.applyQuaternion(tilt)
    model.position.y += Math.max(-0.32, Math.min(0.32, height - y)) / scale
    model.quaternion.premultiply(tilt)
  }
  // 下階時留小腿空間，僅在新落掌前調整一次，不移動承重錨點。
  function landing(target) {
    const a = target.x,
      b = target.z,
      h = sample(a, b)
    if (sample(a, b - 0.31) - h > 0.15 && sample(a, b - 0.13) - h < 0.075) {
      let lo = 0.13,
        hi = 0.31
      for (let i = 0; i < 5; i++) {
        const mid = (lo + hi) * 0.5
        if (sample(a, b - mid) - h > 0.1) hi = mid
        else lo = mid
      }
      target.z += 0.31 - lo
    }
  }
  function pad(st, target, lock) {
    const a = target.x,
      b = target.z,
      h = sample(a, b),
      r = 0.15
    const l = sample(a - r, b),
      u = sample(a + r, b),
      f = sample(a, b + r),
      d = sample(a, b - r)
    const edge = Math.max(Math.abs(l - h), Math.abs(u - h), Math.abs(f - h), Math.abs(d - h)) > 0.075
    st.gx = edge ? 0 : (u - l) / 0.3
    st.gz = edge ? 0 : (f - d) / 0.3
    st.edge = edge
    // 只在高低差附近增加肩髖可滑移範圍，實際補量仍由腿長缺口決定。
    st.allowance =
      edge ||
      Math.abs(height - h) > 0.001 ||
      Math.abs(sample(a, b - 0.38) - h) > 0.16 ||
      Math.abs(sample(a, b + 0.38) - h) > 0.16
        ? 0.24
        : 0
    st.pitch = boar ? Math.min(0, st.gz) * -0.4 : Math.abs(st.gx) * 0.39
    st.tilt.setFromUnitVectors(up, normal.set(-st.gx, 1, -st.gz).normalize())
    st.anchor.y = h
    st.floor = h
    target.y += h - y
    if (!lock) {
      const high = Math.max(l, u, f, d, h, sample(a, b - 0.22), sample(a, b + 0.16))
      if (high - h > 0.1) target.y += high - h
      else if (Math.max(sample(a, b - 0.38), sample(a, b + 0.32)) - h > 0.15) {
        // 擺腿沿前後方向預留過階空間，離邊緣越遠，提掌越少。
        for (let j = 1; j <= 5; j++) {
          const diff = Math.max(sample(a, b - 0.22 - j * 0.032), sample(a, b + 0.16 + j * 0.032)) - h
          if (diff > 0.15) {
            target.y += (diff * (6 - j)) / 6
            break
          }
        }
      }
    }
  }
  return {
    setup,
    landing,
    pad,
    sample,
    reset() {
      fresh = true
    },
  }
}
