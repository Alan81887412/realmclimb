import { wolf, bone } from './species.mjs'
import { headroom } from './headroom.mjs'
import { contacts, padHeight } from './contacts.mjs'
import { wrap, matchPhase, ease } from './timing.mjs'
// 消費碰撞後的實移和站面，不自行推進角色。由呼叫方設定 root 的水平位置及轉向。
export function gait(T, rig, clips) {
  const species = rig.species ?? wolf
  const { clips: names, gait: g, height: h0 } = species
  if (!names || !g || !h0) throw Error('尚未設定物種步態與高度')
  const { idle, walk, fight = walk, trot, run } = names
  const feet = contacts(T, rig)
  const neck = (species.neck ?? []).map((n) => bone(rig.root, n))
  const cap = headroom(T, rig, neck)
  const base = neck.map((b) => b.quaternion.clone())
  let corrected = false
  function restore() {
    if (corrected) for (let i = 0; i < neck.length; i++) neck[i].quaternion.copy(base[i])
    corrected = false
  }
  let name = idle,
    last = null,
    phase = 0,
    old = 0,
    elapsed = 0
  const stride = (n, v) =>
    n === run
      ? Math.max(g.runSpeed, v) /
        (clips[run].speed * (g.cadence + g.cadenceRange * ease((v - g.runSpeed) / g.runRange)))
      : n === walk || n === fight
        ? g.walkMin + g.walkRange * ease(v / g.walkSpeed)
        : 1
  // 奔跑時抬高身體，減少承重末段肩胛為補償穿地而上移的距離。
  const height = (n) => (clips[n] ? padHeight(n, clips[n], species) + (n === run ? h0.runLift : 0) : h0.idle)
  function update(dt, delta, y, heightAt, combat = false) {
    const speed = delta / dt
    const next =
      speed < (name === idle ? g.walkIn : g.walkOut)
        ? idle
        : run && speed > (name === run ? g.runOut : g.runIn)
          ? run
          : trot && speed > (name === trot ? g.trotOut : g.trotIn)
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
    restore()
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
      alpha = ease(elapsed / g.blend)
      old = wrap(old + (b ? delta / (b.duration * b.speed * k0) : dt / rig.duration(last)))
      rig.sample(last, old * rig.duration(last), name, phase * rig.duration(name), alpha)
      h = h * alpha + height(last) * (1 - alpha)
      factor = k * alpha + k0 * (1 - alpha)
      if (alpha === 1) last = null
    } else rig.sample(name, phase * rig.duration(name))
    const influence = name === run ? alpha : last === run ? 1 - alpha : 0
    if (influence && cap) {
      for (let i = 0; i < neck.length; i++) base[i].copy(neck[i].quaternion)
      corrected = true
      cap(influence)
    }
    rig.root.position.y = y + h
    return feet.apply(a, phase, factor, heightAt, alpha, name === run)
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
      restore()
      feet.reset()
      name = idle
      phase = 0
      last = null
    },
  }
}
