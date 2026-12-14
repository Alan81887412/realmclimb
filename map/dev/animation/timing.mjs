// 遊戲時間與顯示幀率分開。呼叫端可在每次 step 後緩存姿勢，依餘量插值。
export function clock(hz = 120) {
  const dt = 1 / hz
  let rest = 0,
    index = 0
  return {
    get index() {
      return index
    },
    advance(seconds, step) {
      rest += Math.max(0, Math.min(0.25, seconds))
      while (rest + 1e-10 >= dt) {
        rest -= dt
        step(dt, ++index)
      }
      return Math.max(0, rest / dt)
    },
  }
}
export const wrap = (x) => x - Math.floor(x)
export const clamp = (x) => Math.min(1, Math.max(0, x))
export function ease(x) {
  x = clamp(x)
  return x * x * (3 - 2 * x)
}
export const crossed = (prev, now, key) => prev < key && now >= key
// 起手、命中、收勢的單調三次映射。命中兩側共用切線，末格不回捲。
export function clipTime(t, dur, hit, length, impact, from = 0) {
  if (!(0 < hit && hit < dur && from <= impact && impact <= length)) throw RangeError('時間錨點順序錯誤')
  const a = (impact - from) / hit,
    b = (length - impact) / (dur - hit),
    k = a + b ? (2 * a * b) / (a + b) : 0
  if (t < hit) {
    const u = clamp(t / hit)
    return from + hit * u * (a + (a - k) * u * (1 - u))
  }
  const u = clamp((t - hit) / (dur - hit))
  return impact + (dur - hit) * u * (b + (k - b) * (1 - u) * (1 - u))
}
// 先比承重腳是否相同，再比各腳在支撐窗中的進度。
export function matchPhase(prev, phase, next) {
  let best = Infinity,
    choice = 0
  for (let i = 0; i < 120; i++) {
    const q = i / 120
    let score = 0
    for (const key in next.feet) {
      const l = prev.feet[key],
        r = next.feet[key]
      const x = wrap(phase - l.start),
        y = wrap(q - r.start)
      if (x < l.duty !== y < r.duty) score += 4
      score += Math.min(Math.abs(x - y), 1 - Math.abs(x - y)) ** 2
    }
    if (score < best) {
      best = score
      choice = q
    }
  }
  return choice
}
