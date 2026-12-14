import { derive, baseStats, SPRINT, WATER, damp } from '../../js/core.js'
import { clamp, ground, water, solids } from './world.mjs'
const stats = derive(baseStats(), 1)
export const dt = 1 / 120,
  radius = 0.5
export function spawn(x = 558, y = 222) {
  return {
    x,
    y,
    h: ground(x, y),
    vx: 0,
    vy: 0,
    vh: 0,
    grounded: true,
    facing: 0,
    speed: 0,
    st: stats.maxSt,
    delay: 0,
    sprint: false,
  }
}
// 物件局部座標中到最近點的距離。相機只檢查鏡頭高度仍會碰到的部分。
export function gap(x, y, o) {
  const dx = x - o.x,
    dy = y - o.y
  return (
    Math.hypot(
      Math.max(0, Math.abs(dx * o.c + dy * o.s) - o.a),
      Math.max(0, Math.abs(dy * o.c - dx * o.s) - o.b),
    ) - o.r
  )
}
function resolve(p, list, r) {
  for (let pass = 0; pass < 6; pass++) {
    let touched = false
    for (const o of list) {
      const x = p.x - o.x,
        y = p.y - o.y
      if (Math.abs(x) > o.reach + r || Math.abs(y) > o.reach + r) continue
      const u = x * o.c + y * o.s,
        v = y * o.c - x * o.s
      const dx = u - clamp(u, -o.a, o.a),
        dy = v - clamp(v, -o.b, o.b)
      const d = Math.hypot(dx, dy),
        target = r + o.r
      if (d >= target - 1e-9) continue
      // 每步遠小於半徑，合法起點不可能一次進入盒心。
      if (!d) return false
      const k = (target - d) / d
      p.x += (dx * o.c - dy * o.s) * k
      p.y += (dx * o.s + dy * o.c) * k
      touched = true
    }
    if (!touched) return true
  }
  return list.every((o) => gap(p.x, p.y, o) >= r - 1e-7)
}
// 直走、斜向滑牆及未來突進共用。多面夾角無解時退回最後安全點。
export function move(p, dx, dy, list = solids, r = radius) {
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (r * 0.25)))
  for (let i = 0; i < n; i++) {
    const x = p.x,
      y = p.y
    p.x = clamp(x + dx / n, 100, 624)
    p.y = clamp(y + dy / n, 55, 430)
    if (!resolve(p, list, r)) {
      p.x = x
      p.y = y
      break
    }
  }
}
export function step(p, ix, iy, walk, sprint, jump) {
  const len = Math.hypot(ix, iy)
  if (len > 1) {
    ix /= len
    iy /= len
  }
  p.delay = Math.max(0, p.delay - dt)
  p.sprint = !!(len && !walk && sprint && (p.sprint ? p.st > 0.5 : p.st >= SPRINT.min))
  if (p.sprint) {
    p.st = Math.max(0, p.st - SPRINT.cost * stats.stCost * dt)
    p.delay = 0.35
  }
  if (!p.delay && !p.guard) p.st = Math.min(stats.maxSt, p.st + 27 * dt)
  const depth = water - ground(p.x, p.y)
  const wade = clamp((depth - WATER.wade) / (WATER.neck - WATER.wade), 0, 1)
  const speed =
    (p.moveK ?? 1) * (walk ? 1.8 : 7.2) * stats.speedMul * (p.sprint ? SPRINT.mul : 1) * (1 - 0.4 * wade)
  p.vx = damp(p.vx, ix * speed, 16, dt)
  p.vy = damp(p.vy, iy * speed, 16, dt)
  const x = p.x,
    y = p.y
  move(p, (p.vx + (p.kx || 0)) * dt + (p.dx || 0), (p.vy + (p.ky || 0)) * dt + (p.dy || 0))
  p.speed = Math.hypot(p.x - x, p.y - y) / dt
  if (p.speed > 0.08) {
    const diff = Math.atan2(p.x - x, p.y - y) - p.facing
    p.facing += clamp(Math.atan2(Math.sin(diff), Math.cos(diff)), -12 * dt, 12 * dt)
  }
  if (jump && p.grounded) {
    p.vh = 6.4
    p.grounded = false
  }
  const floor = ground(p.x, p.y)
  if (!p.grounded) {
    p.h += p.vh * dt - 11 * dt * dt
    p.vh -= 22 * dt
  }
  if (p.grounded || p.h <= floor) {
    p.h = floor
    p.vh = 0
    p.grounded = true
  }
}
export function boom(p, yaw, pitch, length) {
  const dx = -Math.sin(yaw) * Math.cos(pitch),
    dy = -Math.cos(yaw) * Math.cos(pitch)
  for (let d = 0.1; d <= length + 0.1; d += 0.1) {
    const x = p.x + d * dx,
      y = p.y + d * dy,
      h = p.h + 1.27 + d * Math.sin(pitch)
    if (h < ground(x, y) + 0.25) return d - 0.1
    for (const o of solids) {
      if (h > o.top + 0.23 || Math.abs(o.x - x) > o.reach + 0.23 || Math.abs(o.y - y) > o.reach + 0.23)
        continue
      if (gap(x, y, o) < 0.23) return Math.max(0.12, d - 0.1)
    }
  }
  return length
}
