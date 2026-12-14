import { ease } from './timing.mjs'

// 撲空後用實際行程決定換腳快慢。減速或撞停後，兩對掌各補完最後一步。
export function brakeSteps(boar) {
  const slipSpeed = boar ? 2.4 : 1.2
  let pair = -1,
    phase = 0,
    settle = 0,
    lead = 0
  function reset() {
    pair = -1
    phase = settle = lead = 0
  }
  function advance(dt, dist, speed) {
    if (pair < 0) {
      if (speed < 0.05) return false
      pair = 0
    }
    if (speed > 0.22) settle = 0
    if (phase >= 1) {
      if (settle >= 2) return true
      phase = 0
      pair = 1 - pair
    }
    if (speed > slipSpeed) return true
    phase = Math.min(1, phase + Math.max(dt / 0.105, dist / (boar ? 0.23 : 0.16)))
    lead = speed > 0.22 ? Math.min(boar ? 0.106 : 0.074, speed * 0.043) : 0
    if (phase >= 1 && !lead) settle++
    return true
  }
  function foot(st, i, target, center, dx, dz, c, s, speed) {
    // 衝量仍大時讓腳掌貼地滑行，每格更新參考位置，避免拉長承重腿。
    if (speed > slipSpeed) {
      st.sliding = true
      st.anchor.set(dx + c * target.x + s * center, 0, dz - s * target.x + c * center)
      return false
    }
    if (pair !== (i === 0 || i === 3 ? 0 : 1)) return true
    const behind = (st.anchor.x - dx) * s + (st.anchor.z - dz) * c - center
    const reach = boar ? 0.205 : 0.135
    const w = ease(phase)
    target.z += Math.max(-reach, Math.min(reach, behind)) * (1 - w) + lead * w
    target.y += (boar ? 0.052 : 0.038) * Math.sin(Math.PI * phase) ** 2
    return phase >= 1
  }
  return { advance, foot, reset }
}
