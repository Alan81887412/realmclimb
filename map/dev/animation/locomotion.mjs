import { contacts, padHeight } from './contacts.mjs'
import { wrap, matchPhase, ease } from './timing.mjs'
const idle = 'M_wolf_idle',
  walk = 'M_wolf_walk_forward',
  fight = 'M_wolf_walk_fight_forward',
  trot = 'wolf_trot',
  run = 'M_wolf_run_fight_forward'
// 消費碰撞後的實移和站面，不自行推進角色。由呼叫方設定 root 的水平位置及轉向。
export function gait(T, rig, clips) {
  const feet = contacts(T, rig)
  let name = idle,
    last = null,
    phase = 0,
    old = 0,
    elapsed = 0
  const stride = (n, v) =>
    n === run
      ? 0.7 + 0.1 * ease((v - 6.6) / 1.98)
      : n === walk || n === fight
        ? 0.84 + 0.16 * ease(v / 1.5)
        : 1
  const height = (n) => (clips[n] ? padHeight(n, clips[n]) : 0.767)
  function update(dt, delta, y, heightAt, combat = false) {
    const speed = delta / dt
    const next =
      speed < (name === idle ? 0.3 : 0.13)
        ? idle
        : speed > (name === run ? 4.5 : 5.1)
          ? run
          : speed > (name === trot ? 2 : 2.25)
            ? trot
            : combat
              ? fight
              : walk
    if (next !== name && last === null) {
      last = name
      old = phase
      name = next
      elapsed = 0
      phase = clips[last] && clips[name] ? matchPhase(clips[last], old, clips[name]) : 0
      feet.reset()
    }
    feet.restore()
    const a = clips[name],
      k = stride(name, speed)
    phase = wrap(phase + (a ? delta / (a.duration * a.speed * k) : dt / rig.duration(name)))
    let alpha = 1,
      h = height(name),
      factor = k
    if (last !== null) {
      const b = clips[last],
        k0 = stride(last, speed)
      elapsed += dt
      alpha = ease(elapsed / 0.2)
      old = wrap(old + (b ? delta / (b.duration * b.speed * k0) : dt / rig.duration(last)))
      rig.sample(last, old * rig.duration(last), name, phase * rig.duration(name), alpha)
      h = h * alpha + height(last) * (1 - alpha)
      factor = k * alpha + k0 * (1 - alpha)
      if (alpha === 1) last = null
    } else rig.sample(name, phase * rig.duration(name))
    rig.root.position.y = y + h
    return feet.apply(a, phase, factor, heightAt, alpha)
  }
  return {
    update,
    get name() {
      return name
    },
    get phase() {
      return phase
    },
    reset() {
      feet.reset()
      name = idle
      phase = 0
      last = null
    },
  }
}
