import { contacts } from './contacts.mjs'
import { Motion, leapProgress, leapHeight } from './root_motion.mjs'
import { clamp, ease, crossed } from './timing.mjs'
const idle = 'M_wolf_idle',
  bite = 'M_leopard_skill_feipu',
  start = 'M_wolf_jump_start',
  loop = 'M_wolf_jump_loop',
  end = 'M_wolf_jump_end'
// 每次起手以 play 啟動。水平位移只有 sweep 能寫入。命中交給遊戲，接觸結果決定合口與落空。
export function pounce(T, rig, actor, sweep) {
  const pads = contacts(T, rig),
    motion = new Motion(actor, sweep)
  const bone = (n) => rig.root.getObjectByName(n)
  const root = bone('root'),
    neck = bone('neck1'),
    throat = bone('neck2'),
    head = bone('head'),
    jaw = bone('jaw_01'),
    chin = bone('jaw')
  const parts = [neck, throat, head, jaw, chin],
    saved = parts.map(() => new T.Quaternion()),
    base = new T.Vector3()
  let M,
    line,
    length,
    t,
    hitTime,
    miss,
    edited = false,
    landed = false
  const progress = (time) => (line ? clamp(time / M.strike) : leapProgress(time / M.strike))
  function restore() {
    pads.restore()
    if (!edited) return
    root.position.copy(base)
    for (let i = 0; i < parts.length; i++) parts[i].quaternion.copy(saved[i])
    edited = false
  }
  function play(move, distance) {
    restore()
    pads.reset()
    motion.reset()
    M = move
    line = M.shape === 'line'
    length = line ? M.dash : Math.max(M.min, Math.min(M.max, distance))
    t = -M.wind
    hitTime = null
    miss = landed = false
  }
  function contact() {
    if (hitTime === null) hitTime = t
  }
  function step(dt) {
    const prev = t
    t += dt
    if (t < 0 || prev >= M.strike + 0.6) return
    if (!landed && prev < M.strike) {
      motion.advance(progress(prev), progress(t), length, actor.head, dt)
      if (crossed(prev, t + 1e-10, M.strike)) {
        landed = true
        t = Math.max(t, M.strike)
      }
    } else if (miss && t - M.strike < 0.6) {
      // 同 js/game.js 的 WHIFF，落地後約 0.75 m，仍走同一條碰撞路徑。
      const d = 0.75 * 7 * Math.exp(-7 * (t - M.strike)) * dt
      motion.move(Math.sin(actor.head) * d, Math.cos(actor.head) * d, dt, actor.head)
    }
  }
  function sample() {
    const u = clamp(t / M.strike),
      recovery = t - M.strike
    const launch = line ? bite : start
    if (t < 0) {
      const w = ease((t + M.wind) / M.wind)
      rig.sample(idle, t + M.wind, launch, 0, w)
    } else if (line) {
      // 豹撲擊02 的第一次前掌落地約在原片 0.48 秒，後段留給受力與收勢。
      const source = 0.48 * u + Math.max(0, recovery)
      rig.sample(
        bite,
        Math.min(source, rig.duration(bite)),
        idle,
        Math.max(0, recovery),
        ease((recovery - 0.4) / 0.32),
      )
    } else if (t < 0.25) {
      rig.sample(start, t, loop, Math.max(0, t - 0.14), ease((t - 0.14) / 0.11))
    } else if (t < 0.5) {
      rig.sample(loop, t - 0.14, end, Math.max(0, t - 0.44), ease((t - 0.35) / 0.15))
    } else {
      rig.sample(
        end,
        Math.min(0.06 + recovery, rig.duration(end)),
        idle,
        recovery,
        ease((recovery - 0.44) / 0.4),
      )
    }
    return u
  }
  // 正式地圖使用 E(X,Y) 的座標轉換。攝影棚令 X、Y 直接映射到 x、z。
  function pose(heightAt, mapSpace = true) {
    restore()
    const u = sample()
    base.copy(root.position)
    for (let i = 0; i < parts.length; i++) saved[i].copy(parts[i].quaternion)
    edited = true
    const recovery = Math.max(0, t - M.strike)
    const load = t < 0 ? ease((t + M.wind) / M.wind) : 1 - ease(u / 0.3)
    const airborne = t > 0 && t < M.strike
    const settle = ease(recovery / 0.15)
    // 去掉素材位移，保留四肢、胸背及落地吸震。只有一條垂直飛行曲線。
    const influence = t < 0 ? ease((t + M.wind) / M.wind) : 1 - settle
    root.position.z = 0.064
    root.position.y += influence * (0.115 - root.position.y)
    const closing = hitTime ?? (line ? 0.72 * M.strike : M.strike)
    const gape = ease((t + 0.12) / 0.19) * (1 - ease((t - closing + 0.065) / 0.08))
    const nod = ease((t - closing + 0.105) / 0.11) * (1 - ease((t - closing) / 0.22))
    neck.rotateX(0.32 * load + 0.07 * nod - 0.06 * gape)
    throat.rotateX(0.06 * nod - 0.15 * gape)
    head.rotateX((line ? 0.11 : -0.07) * nod - 0.13 * gape)
    jaw.quaternion.slerp(identity, ease((t + 0.25) / 0.2) * (1 - ease((recovery - 0.13) / 0.23)))
    jaw.rotateX(0.54 * gape)
    chin.rotateX(0.18 * gape)
    if (miss && recovery > 0) neck.rotateX(0.21 * Math.sin(Math.PI * clamp(recovery / 0.56)))
    const x = mapSpace ? actor.X - 600 : actor.X,
      z = mapSpace ? 550 - actor.Y : actor.Y
    const floor = heightAt(x, z)
    const h = line ? 0.57 * 4 * u * (1 - u) : leapHeight(u, length)
    rig.root.rotation.set(0, mapSpace ? Math.PI - actor.head : actor.head, 0)
    rig.root.position.set(x, floor + 0.77 - 0.04 * load + h, z)
    rig.root.updateMatrixWorld(true)
    if (airborne) {
      pads.reset()
      rig.root.position.y += Math.max(0, 0.003 + Math.min(0.055, h * 0.3) - rig.minY() + floor)
      rig.root.updateMatrixWorld(true)
    } else {
      // 預備、落地與停步保留換腳動作，穩定後才全權鎖定。
      const weight = t < 0 ? 1 - ease((t + 0.34) / 0.34) : ease((recovery - 0.38) / 0.31)
      pads.apply(null, 0, 1, heightAt, weight)
    }
  }
  const identity = new T.Quaternion()
  return {
    play,
    step,
    pose,
    contact,
    restore,
    motion,
    get time() {
      return t
    },
    get landed() {
      return landed
    },
    get hit() {
      return hitTime !== null
    },
    get recovery() {
      return M.recover + (miss ? 0.3 : 0)
    },
    finish() {
      miss = hitTime === null
    },
  }
}
