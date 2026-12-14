import { clamp, ease, wrap } from './timing.mjs'
// sweep(actor,x,y,heading) 同 mobSweep，必須寫回 X、Y。結果以實移為準。
// 一般角色的 step 衝量與自動貼近應先合成一條距離曲線，不要在外面再加一次。
export class Motion {
  constructor(actor, sweep) {
    this.actor = actor
    this.sweep = sweep
    this.reset()
  }
  reset() {
    this.distance = this.delta = this.speed = this.phase = 0
    this.blocked = false
  }
  move(dx, dy, dt, heading) {
    const a = this.actor,
      x = a.X,
      y = a.Y
    this.sweep(a, x + dx, y + dy, heading)
    this.delta = Math.hypot(a.X - x, a.Y - y)
    this.distance += this.delta
    this.speed = dt > 0 ? this.delta / dt : 0
    return this.delta
  }
  // 沿前進軌跡取相鄰差值。受阻後不追補缺口。
  advance(prev, now, meters, heading, dt) {
    if (this.blocked) {
      this.delta = this.speed = 0
      return 0
    }
    const step = (now - prev) * meters
    const d = this.move(Math.sin(heading) * step, Math.cos(heading) * step, dt, heading)
    if (d + 1e-6 < Math.abs(step) * 0.99) this.blocked = true
    return d
  }
  cycle(clip, stride = 1) {
    this.phase = wrap(this.phase + this.delta / (clip.speed * clip.duration * stride))
    return this.phase
  }
}
export const leapProgress = (t) => 0.8 * clamp(t) + 0.2 * ease(t)
export const leapHeight = (t, d) => Math.min(0.9, Math.max(0.25, d * 0.16)) * 4 * clamp(t) * (1 - clamp(t))
