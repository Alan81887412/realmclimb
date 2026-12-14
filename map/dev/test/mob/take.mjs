import { AI, MON, MOVES } from '../../../../js/core.js'
import { mobMotion, cadence } from '../../animation/mob_motion.mjs'
import { ease } from '../../animation/timing.mjs'
export function attacks(boar) {
  return (
    boar ? ['boar_charge', 'boar_spin', 'boar_kick'] : ['tiger_lunge', 'tiger_pounce', 'tiger_swipe']
  ).map((id) => {
    const M = MOVES[id]
    return {
      name: id,
      M,
      n: Math.ceil(60 * (M.wind + M.strike + M.recover)) + 18,
      dt: 1 / 60,
      dist: M.dash || (M.shape === 'leap' ? 8 : 0),
    }
  })
}
export function takes(T, r, s) {
  const boar = s === 'boar',
    normal = MON[boar ? 'boar' : 'tiger'].speed,
    rush = normal * AI.rush
  const player = mobMotion(T, r, r.root.children[0], s)
  if (!player.corrected) throw Error('模型已更換，請重新校正頭部')
  // 時間沿用灰狼 D，兩級追擊直接取本體速度。
  const keys = [
    [0, 0],
    [0.65, 0],
    [1.12, 1.5],
    [2.15, 1.5],
    [2.65, 3],
    [3.7, 3],
    [4.4, normal],
    [5.6, normal],
    [6.1, rush],
    [7.56, rush],
    [8.18, 3],
    [8.65, 1.5],
    [9.15, 0],
    [10, 0],
  ]
  const list = []
  for (const speed of [1.25, 1.5, 3, normal, rush]) {
    const hz = cadence(boar, speed)
    list.push({ name: 'C' + Number(speed.toFixed(4)), n: 480, dt: 1 / (240 * hz), speed })
  }
  list.push({ name: 'D', n: 600, dt: 1 / 60 })
  list.push(...attacks(boar))
  let total
  function step(take, i) {
    const { dt, M, dist } = take,
      t = (i + 1) * dt
    if (!i) {
      player.reset()
      r.root.position.setScalar(0)
      total = 0
    }
    let v = take.speed,
      h = take.heading ? take.heading(t) : take.h || 0,
      label = take.name
    if (M) {
      const next = dist * Math.max(0, Math.min(1, (t - M.wind) / M.strike))
      v = (next - total) / dt
      label = M.name + ' ' + (t < M.wind ? '蓄力' : t < M.wind + M.strike ? '出招' : '收勢')
    } else if (v === undefined) {
      const k = keys.findIndex((k) => t <= k[0]),
        [a, x] = keys[k - 1],
        [b, y] = keys[k]
      v = x + (y - x) * ease((t - a) / (b - a))
      h = 0.94 * ease((t - 6.32) / 1.14)
      label = v < 0.01 ? '待機' : v < 2 ? '慢步' : v < 4 ? '小跑' : v > normal ? '遠距追擊' : '普通追擊'
    }
    r.root.rotation.set(0, h, 0, 'YXZ')
    r.root.position.x += Math.sin(h) * v * dt
    r.root.position.z += Math.cos(h) * v * dt
    total += v * dt
    if (take.ha) r.root.position.y = take.ha(r.root.position.x, r.root.position.z)
    const states = player.update(dt, v * dt, M, t, take.ha)
    return { t, v, h, total, states, label }
  }
  return { list, step }
}
