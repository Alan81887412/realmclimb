// 戰鬥只處理地圖座標、輸入與事件。與畫面及音效分離，供固定時步重播。
import {
  MON,
  PUSH,
  MOVES,
  MOVESET,
  AI,
  SPRINT,
  DODGES,
  GUARD,
  PERFECT,
  CHARGE,
  COMBO_WIN,
  LOCK,
  MANA,
  ENRAGE,
  derive,
  baseStats,
  monStats,
  lvDeal,
  lvHurt,
  dampAng,
  angDiff,
  lerp,
} from '../../js/core.js'
import { spawn, step, move, gap, dt } from './motion.mjs'
import { solids, ground, clamp } from './world.mjs'
const { sin, cos, atan2, hypot, abs, min, max, round } = Math
const sword = MOVESET['1h'],
  stats = derive(baseStats(), 1)
const counter = {
  ...sword.back,
  name: '反擊',
  cost: round(sword.back.cost * 0.5),
  heavy: 1,
  stag: 7,
  lunge: max(4.5, sword.back.lunge),
}
const value = (v, k) => (Array.isArray(v) ? lerp(v[0], v[1], k) : v)
const feel = {
  armor: 0.035,
  light: 0.05,
  heavy: 0.1,
  crush: 0.14,
  brk: 0.16,
  parry: 0.13,
  block: 0.05,
  hurt: 0.06,
  broken: 0.09,
  perfect: PERFECT.slow,
}
const dec = (x) => max(0, x - dt)
const angle = (a, b) => atan2(b.x - a.x, b.y - a.y)
export const dist = (a, b) => hypot(a.x - b.x, a.y - b.y)
const progress = (t) => 1.6 * t - 0.6 * t * t
export function beast(type, x, y, pack = null) {
  const D = MON[type],
    lv = type === 'wolf' ? 2 : 1,
    S = monStats(type, lv, false)
  return {
    type,
    D,
    lv,
    ...S,
    pack,
    max: S.hp,
    r: D.body * S.size,
    x,
    y,
    h: ground(x, y),
    home: { x, y },
    facing: 0,
    t: 0,
    state: 'idle',
    cd: 0,
    cool: {},
    backCd: 0,
    immune: 0,
    flash: 0,
    kx: 0,
    ky: 0,
    wander: 0,
    speed: 0,
    calm: 0,
  }
}
export function meadow() {
  return [
    beast('boar', 458, 243),
    beast('wolf', 420, 220),
    beast('wolf', 360, 277, 1),
    beast('wolf', 354, 277, 1),
  ]
}
export function battle(p = spawn(), mobs = meadow(), rng = Math.random) {
  Object.assign(p, {
    hp: stats.maxHp,
    max: stats.maxHp,
    mp: stats.maxMp,
    combo: 0,
    window: 0,
    cwin: 0,
    counter: 0,
    iframe: 0,
    dodgeI: 0,
    dodgeCd: 0,
    dashWin: 0,
    stun: 0,
    sprintT: 0,
    guardT: 0,
    kx: 0,
    ky: 0,
    flash: 0,
    calm: 0,
    held: 0,
  })
  return { p, mobs, rng, stop: 0, time: 0, events: [], packs: {}, pending: [] }
}
function impact(b, target, grade, amount, text) {
  b.stop = max(b.stop, feel[grade])
  b.p.calm = 0
  target.flash = 1
  b.events.push({ target, grade, amount, text })
}
// 線段遮蔽避免隔著薄牆命中。
function clear(a, b) {
  const n = Math.ceil(dist(a, b) / 0.18)
  for (let i = 1; i < n; i++) {
    const x = lerp(a.x, b.x, i / n),
      y = lerp(a.y, b.y, i / n)
    for (const o of solids)
      if (abs(x - o.x) <= o.reach && abs(y - o.y) <= o.reach && gap(x, y, o) <= 0) return false
  }
  return true
}
export function nearest(b, range = LOCK.range, cone = Math.PI) {
  const p = b.p
  let best = null
  for (const w of b.mobs) {
    const d = dist(p, w)
    if (w.hp > 0 && d <= range && abs(angDiff(p.facing, angle(p, w))) <= cone && clear(p, w)) {
      best = w
      range = d
    }
  }
  return best
}
function start(b, A, code, k = 1) {
  const p = b.p,
    cost = value(A.cost, k) * stats.stCost
  if (p.st < cost) return
  const target = p.lock || nearest(b, 5.5 + (A.lunge || 0), 0.9)
  if (target) p.facing = angle(p, target)
  let lunge = A.lunge || 0
  if (target && lunge) lunge = clamp(dist(p, target) - target.r - min(2.1, A.range * 0.58), 0.3, lunge)
  p.atk = {
    A,
    code,
    k,
    t: 0,
    dmg: value(A.dmg, k),
    hit: A.hit / stats.atkSpeed,
    dur: A.dur / stats.atkSpeed,
    lunge,
    x: p.x,
    y: p.y,
    f: p.facing,
  }
  p.guard = false
  p.queued = null
  p.st -= cost
  p.delay = 0.7
  p.sprintT = 0
  p.kx += sin(p.facing) * A.step
  p.ky += cos(p.facing) * A.step
}
function command(b, key, ix, iy) {
  const p = b.p
  if (key === 'lock') {
    p.lock = p.lock ? null : nearest(b)
    return
  }
  if (!p.hp || p.stun) return
  if (key === 'dodge') {
    if (p.dodge || p.dodgeCd) return
    const target = p.lock || nearest(b, 8, 0.9),
      f = target ? angle(p, target) : p.facing
    const n = hypot(ix, iy)
    let kind = 'roll'
    if (!n) {
      ix = -sin(f)
      iy = -cos(f)
      kind = 'back'
    } else {
      ix /= n
      iy /= n
      if (p.lock) {
        const dot = ix * sin(f) + iy * cos(f)
        kind = dot < 0 && abs(ix * cos(f) - iy * sin(f)) <= abs(dot) * 0.7 ? 'back' : 'step'
      }
    }
    const G = DODGES[kind]
    if (p.st < G.cost) return
    p.atk = p.charge = p.queued = null
    p.guard = false
    p.st -= G.cost
    p.delay = 0.8
    p.sprintT = 0
    p.facing = kind === 'roll' ? atan2(ix, iy) : f
    p.dodge = { kind, G, t: 0, ix, iy }
    p.dodgeI = G.iframe
    p.dashWin = 0
    return
  }
  if (p.charge) return
  if (p.atk || p.dodge) {
    if (!p.atk || p.atk.t > 0.1 || key === 'heavy') p.queued = key
    return
  }
  if (key === 'heavy') {
    if (p.window && p.combo) {
      const two = p.combo >= 2
      p.combo = p.window = 0
      start(b, two ? sword.b : sword.a2, two ? 11 : 10)
    } else if (!p.guard && p.st > 4) p.charge = { t: 0, key: true }
  } else if (p.cwin) {
    p.cwin = p.dashWin = 0
    start(b, counter, 14)
  } else if (p.dashWin) {
    p.dashWin = 0
    start(b, p.back ? sword.back : sword.dodge, p.back ? 14 : 9)
  } else if (p.sprintT >= SPRINT.atk) start(b, sword.sprint, 12)
  else {
    const i = p.window ? p.combo : 0
    start(b, sword.light[i], i)
  }
}
function state(w, s) {
  w.state = s
  w.t = 0
}
function cooldown(b, w) {
  return (AI.cd[0] + b.rng() * AI.cd[1]) * (w.D.pace || 1) * (w.enr ? 0.6 : 1)
}
function stagger(b, w, d) {
  if (w.state === 'recover') w.cd = max(w.cd, w.recover - w.t + cooldown(b, w))
  state(w, 'stagger')
  w.stag = d
  w.immune = d + 0.9
  w.retreat = d >= 0.4 && w.type !== 'wolf' && !w.backCd && dist(w, b.p) - w.r <= 4.5
}
function alert(b, w) {
  w.target = true
  if (w.pack) for (const m of b.mobs) if (m.pack === w.pack && m.hp) m.target = true
}
function hit(b, a) {
  const { A, k, code } = a,
    p = b.p
  a.done = true
  a.judged = a.t
  const stop = A.stag || (A.heavy && (code !== 8 || k >= 0.5))
  const strong = A.fx === 'h' || A.fx === 's' || code === 8
  let any = false
  for (const w of b.mobs) {
    const d = dist(p, w)
    if (
      !w.hp ||
      d > A.range + w.r ||
      (d > 1 + w.r && A.arc < 3 && abs(angDiff(p.facing, angle(p, w))) > A.arc) ||
      !clear(p, w)
    )
      continue
    any = true
    const crit = p.counter > 0 || b.rng() < stats.crit * (A.crit || 1)
    const amount = max(
      1,
      round(a.dmg * stats.dmgMul * lvDeal(w.lv - 1) * (crit ? 1.6 : 1) * (p.counter ? PERFECT.mul : 1)),
    )
    const wind = w.state === 'wind',
      acting = wind || w.state === 'strike',
      big = amount >= w.max * AI.big
    const interrupt = wind && stop && !w.M.armor
    const grade = interrupt
      ? 'brk'
      : crit || (code === 8 && k >= 0.95)
        ? 'crush'
        : strong
          ? 'heavy'
          : acting
            ? 'armor'
            : 'light'
    impact(b, w, grade, amount, interrupt ? '打斷' : crit ? '暴擊' : A.name)
    p.mp = min(stats.maxMp, p.mp + (strong ? MANA.heavy : MANA.hit))
    w.hp = max(0, w.hp - amount)
    if (!w.hp) {
      state(w, 'dead')
      if (p.lock === w) p.lock = nearest(b, LOCK.next)
      continue
    }
    alert(b, w)
    if (w.state === 'circle' && w.t >= 0.7) state(w, 'chase')
    if (
      (stop && w.state !== 'strike' && (!wind || !w.M.armor)) ||
      (acting ? wind && big && !w.M.armor : !w.immune && w.state !== 'stagger')
    ) {
      stagger(b, w, stop ? (A.stag || 5) / 10 : big ? 0.4 : 0.18)
      const impulse = (A.push || (big ? 8 : 4)) / w.size,
        f = angle(p, w)
      w.kx = sin(f) * impulse
      w.ky = cos(f) * impulse
    }
  }
  if (any) p.counter = p.cwin = 0
}
function player(b, input) {
  const p = b.p,
    { ix = 0, iy = 0 } = input
  for (const k of ['window', 'counter', 'iframe', 'dodgeI', 'dodgeCd', 'dashWin', 'stun', 'flash'])
    p[k] = max(0, p[k] - dt * (k === 'flash' ? 8 : 1))
  if (p.lock && (!p.lock.hp || dist(p, p.lock) > LOCK.lose)) p.lock = null
  for (const key of b.pending) command(b, key, ix, iy)
  b.pending.length = 0
  p.recoil = max(0, (p.recoil || 0) - dt * 5)
  p.guard = !!(input.guard && !p.atk && !p.dodge && !p.charge && !p.stun)
  p.guardT = p.guard ? p.guardT + dt : 0
  p.held = input.light ? p.held + dt : 0
  if (p.held >= CHARGE.hold && !p.atk && !p.dodge && !p.charge && !p.guard && !p.stun && p.st > 4)
    p.charge = { t: 0 }
  if (p.charge) {
    const c = p.charge
    c.t += dt
    p.delay = max(p.delay, 0.3)
    c.k = min(1, (c.t * stats.atkSpeed) / sword.heavy.full)
    if (!(c.key ? input.heavy : input.light) || c.t >= CHARGE.max) {
      p.charge = null
      if (c.key || c.t >= CHARGE.min) start(b, sword.heavy, 8, c.key && c.t < 0.14 ? 0 : c.k)
    }
  }
  const a = p.atk,
    d = p.dodge,
    free = !a && !d && !p.guard && !p.charge && !p.stun
  p.moveK = p.stun || d || a?.lunge ? 0 : a ? 0.3 : p.guard ? GUARD.move : p.charge ? CHARGE.move : 1
  const face = p.facing
  p.dx = p.dy = 0
  if (d || a?.lunge) {
    const t = d || a,
      duration = d ? d.G.dur : a.hit
    const length =
      (d ? d.G.dist : a.lunge) * (progress(min(1, (t.t + dt) / duration)) - progress(min(1, t.t / duration)))
    p.dx = length * (d ? d.ix : sin(a.f))
    p.dy = length * (d ? d.iy : cos(a.f))
    if (d || a.t < a.hit) p.vx = p.vy = 0
  }
  p.kx *= Math.exp(-9 * dt)
  p.ky *= Math.exp(-9 * dt)
  const x = p.x,
    y = p.y
  step(p, ix, iy, input.walk, free && input.boost, free && input.jump)
  if (!d)
    for (const w of b.mobs)
      if (w.hp && dist(p, w) < w.r + 0.5 && dist(p, w) < hypot(x - w.x, y - w.y)) {
        p.x = x
        p.y = y
        p.h = p.grounded ? ground(x, y) : max(ground(x, y), p.h)
        p.speed = 0
        break
      }
  if (!free) p.facing = face
  if (p.lock && !p.sprint && !d && (!a || a.t < a.hit * 0.8))
    p.facing = dampAng(face, angle(p, p.lock), a ? 7 : 14, dt)
  else if (p.guard || p.charge) {
    const w = nearest(b, 5.5, 0.9)
    if (w) p.facing = dampAng(face, angle(p, w), 14, dt)
  }
  p.sprintT = p.sprint ? p.sprintT + dt : 0
  if (d) {
    d.t += dt
    if (d.t + 1e-8 >= d.G.dur) {
      p.dodge = null
      p.dodgeCd = 0.14
      p.back = d.kind === 'back'
      p.dashWin = d.G.win
    }
  }
  if (a) {
    a.t += dt
    if (!a.done && a.t + 1e-8 >= a.hit) hit(b, a)
    if (a.t + 1e-8 >= a.dur) {
      p.combo = a.code < 2 ? a.code + 1 : 0
      p.window = p.combo ? COMBO_WIN : 0
      p.atk = null
    }
  }
  if (!p.atk && !p.dodge && p.queued) {
    const next = p.queued
    p.queued = null
    command(b, next, ix, iy)
  }
  p.calm += dt
  p.safe = p.x >= 470 && p.y >= 152 && p.y <= 340
  p.hp = min(p.max, p.hp + p.max * dt * (p.safe ? 0.06 : p.calm > 6 ? 0.008 : 0))
}
export function hurt(b, w) {
  const p = b.p,
    M = w.M
  if (!p.hp || p.safe) return
  if (p.dodgeI) {
    p.dodgeI = max(p.dodgeI, 0.12)
    p.counter = PERFECT.counter
    p.cwin = 1.2
    p.st = min(stats.maxSt, p.st + PERFECT.st)
    p.mp = min(stats.maxMp, p.mp + PERFECT.mp)
    impact(b, p, 'perfect', 0, '完美閃避')
    return
  }
  if (p.iframe) return
  const f = angle(p, w),
    raw = w.dmg * M.dmg
  let amount = raw * stats.defMul * lvHurt(w.lv - 1),
    grade = 'hurt',
    kb = 9
  if (p.guard && abs(angDiff(p.facing, f)) <= GUARD.arc) {
    const need = raw * GUARD['1h'].st
    if (p.guardT <= GUARD.parry + 1e-8) {
      p.counter = PERFECT.counter
      p.cwin = 1.2
      p.iframe = 0.3
      p.st = min(stats.maxSt, p.st + 12)
      p.mp = min(stats.maxMp, p.mp + PERFECT.mp)
      stagger(b, w, 1.3)
      impact(b, w, 'parry', 0, '精準格擋')
      return
    }
    if (M.heavy || p.st < need) {
      grade = 'broken'
      kb = 5
      amount *= 1 - (M.heavy ? GUARD.heavyCut : (GUARD['1h'].cut * p.st) / need)
      p.st = 0
      p.delay = 1.4
      p.stun = GUARD.stun
      p.guard = false
    } else {
      grade = 'block'
      kb = 2.5
      p.st -= need
      p.delay = 0.9
      amount *= 1 - GUARD['1h'].cut
    }
  }
  p.recoil = 1
  p.iframe = grade === 'block' ? 0.15 : 0.45
  if (grade !== 'block') {
    p.atk = p.charge = p.queued = null
    p.cwin = 0
  }
  amount = max(1, round(amount))
  p.hp = max(0, p.hp - amount)
  p.kx -= sin(f) * kb
  p.ky -= cos(f) * kb
  impact(b, p, grade, amount, grade === 'broken' ? '破防' : grade === 'block' ? '格擋' : M.name)
}
export function windup(w, M, p) {
  state(w, 'wind')
  w.M = M
  w.last = M.id
  if (w.hp / w.max < ENRAGE.at) w.enr = true
  w.wind = max(0.4, min(M.wind, ENRAGE.minWind), M.wind * (w.enr ? ENRAGE.wind : 1))
  w.recover = M.recover * (w.enr ? ENRAGE.recover : 1)
  w.cool[M.id] = M.cd
  if (!M.behind) w.facing = angle(w, p)
  w.travel = M.shape === 'leap' ? round(10 * clamp(dist(w, p), M.min, M.max)) / 10 : M.dash
  w.tag = w.whiff = w.judged = false
}
export function forecast(w) {
  const M = w.M,
    f = w.facing + M.dir
  const x = w.state === 'wind' ? w.x : w.ox,
    y = w.state === 'wind' ? w.y : w.oy
  const offset = M.shape === 'leap' ? w.travel : 0
  return {
    x: x + sin(f) * offset,
    y: y + cos(f) * offset,
    f,
    r: M.r + (M.shape === 'cone' ? w.r * 0.5 : 0),
    arc: M.arc,
    width: M.w + 0.9 + w.r * 0.4,
    length: M.dash + w.r + 0.9,
  }
}
function strike(b, w) {
  const M = w.M,
    p = b.p
  if (!w.judged) {
    const s = forecast(w)
    const line = M.shape === 'line'
    if (line || w.t + 1e-8 >= M.at - 0.02 || w.t >= M.strike) {
      const d = dist(s, p)
      const hit = line
        ? dist(w, p) < s.width / 2
        : d < s.r + 0.35 && (M.shape !== 'cone' || d < 0.9 || abs(angDiff(s.f, angle(s, p))) < s.arc + 0.12)
      if (hit && clear(w, p)) {
        w.tag = !p.dodgeI
        w.judged = true
        hurt(b, w)
      } else if (!line) w.judged = true
    }
  }
  if (w.state === 'strike' && w.t + 1e-8 >= M.strike) {
    state(w, 'recover')
    if (w.pack) b.packs[w.pack] = AI.packGap
    if (!w.tag && (M.shape === 'leap' || (M.shape === 'line' && M.dash >= 3))) {
      w.whiff = true
      w.recover += 0.3
    }
  }
}
function choose(b, w, d, rel) {
  if (
    w.pack &&
    (b.packs[w.pack] > 0 || b.mobs.some((o) => o.pack === w.pack && ['wind', 'strike'].includes(o.state)))
  )
    return false
  let best = 0,
    pool = []
  for (const name of w.D.moves) {
    const M = MOVES[name]
    if (d < M.min || d > M.max || w.cool[M.id] > 0 || w.hp / w.max > M.low || (M.behind && rel < 2.1))
      continue
    const pr = M.behind ? 3 : M.cd ? 2 : M.id === w.last ? 0.5 : 1
    if (pr > best) {
      pool = []
      best = pr
    }
    if (pr === best) pool.push(M)
  }
  if (!pool.length) return true
  windup(w, pool[Math.floor(b.rng() * pool.length)], b.p)
  return true
}
function enemy(b, w, index) {
  const p = b.p,
    D = w.D,
    d = dist(w, p),
    f = angle(w, p),
    rel = abs(angDiff(w.facing, f))
  w.t += dt
  w.flash = max(0, w.flash - dt * 8)
  if (!w.hp) {
    if (w.t >= 20) Object.assign(w, beast(w.type, w.home.x, w.home.y, w.pack), { target: false, enr: false })
    return
  }
  if (d > 78 && w.state === 'idle' && w.hp === w.max) return
  w.cd = dec(w.cd)
  w.immune = dec(w.immune)
  w.backCd = dec(w.backCd)
  for (const k in w.cool) w.cool[k] = dec(w.cool[k])
  if (p.safe || !p.hp || dist(p, w.home) > 42) w.target = false
  if (!p.safe && p.hp && !w.target && D.temper === 'pack' && d < D.aggro && dist(p, w.home) < 34) alert(b, w)
  if (w.target && w.state === 'idle') state(w, 'chase')
  if (!w.target && ['chase', 'circle'].includes(w.state)) state(w, 'idle')
  let dx = 0,
    dy = 0
  function advance(a, s) {
    dx += sin(a) * s * dt
    dy += cos(a) * s * dt
  }
  const turn = (a, k = 10) => (w.facing = dampAng(w.facing, a, k, dt))
  switch (w.state) {
    case 'idle': {
      w.calm += dt
      if (w.calm >= AI.reset && w.hp < w.max) {
        w.hp = w.max
        w.enr = false
        w.cool = {}
      }
      w.wander -= dt
      if (w.wander <= 0) {
        const a = b.rng() * Math.PI * 2,
          r = b.rng() * 6
        w.point = { x: w.home.x + sin(a) * r, y: w.home.y + cos(a) * r }
        w.wander = 2.5 + b.rng() * 4
      }
      if (dist(w, w.point) > 0.05) {
        const a = angle(w, w.point)
        advance(a, dist(w, w.home) > 10 ? D.speed * 0.8 : 1.5)
        turn(a)
      }
      break
    }
    case 'chase': {
      w.calm = 0
      const free = !w.cd && choose(b, w, d, rel)
      if (w.state === 'wind') break
      if (d > (free ? max(1.6, w.r * (PUSH.body + PUSH.fwd) + PUSH.r + 0.3) : D.orbit + 1.2))
        advance(f, D.speed * (d > AI.far ? AI.rush : 1))
      else {
        advance(f + ((index % 2 ? -1 : 1) * Math.PI) / 2, D.speed * 0.5)
        if (d < D.orbit - 1.5) advance(f, -D.speed * 0.4)
      }
      turn(f)
      break
    }
    case 'wind':
      if (w.target && w.t < w.wind * w.M.track) turn(f, 9)
      if (w.t + 1e-8 >= w.wind) {
        state(w, 'strike')
        w.ox = w.x
        w.oy = w.y
      }
      break
    case 'strike':
      advance(w.facing, (w.travel / w.M.strike) * clamp((w.M.strike + dt - w.t) / dt, 0, 1))
      break
    case 'recover': {
      if (w.whiff && w.t < 0.6) advance(w.facing, 0.75 * 7 * Math.exp(-7 * w.t))
      if (w.t >= w.recover) {
        const kick = MOVES.boar_kick
        if (w.type === 'boar' && w.target && !w.cool[kick.id] && rel > 2.1 && d < kick.max) {
          windup(w, kick, p)
          w.cool[kick.id] = 2.5
        } else {
          state(w, 'chase')
          w.cd = cooldown(b, w)
        }
      }
      break
    }
    case 'stagger':
      if (w.t >= w.stag) {
        w.cd = max(w.cd, 0.25)
        state(w, 'chase')
        if (w.retreat && w.target) {
          state(w, 'circle')
          w.start = d
          w.turn = b.rng() < 0.5 ? 1 : -1
          w.backCd = 8
          w.arc = 0
          w.radius = 0
          w.flipped = false
        }
      }
      break
    case 'circle':
      if (d > (w.radius || w.start + 0.62 * D.speed * 0.7) + 3.5 || w.t > 2.9 || w.arc >= 2.6) {
        state(w, 'chase')
        w.cd = 0
      } else if (w.t < 0.7) {
        advance(f, -0.62 * D.speed * (1 - (0.5 * w.t) / 0.7))
        turn(f)
      } else {
        if (!w.radius) w.radius = clamp(d, D.orbit * 0.8, D.orbit + 1.2)
        advance(f + (w.turn * Math.PI) / 2, D.speed)
        advance(f, (d - w.radius) * 3)
        w.arc += (D.speed * dt) / max(2, d)
        turn(f + w.turn * 0.63, 8)
      }
      break
  }
  const x = w.x,
    y = w.y
  w.kx *= Math.exp(-8 * dt)
  w.ky *= Math.exp(-8 * dt)
  move(w, dx + w.kx * dt, dy + w.ky * dt, solids, w.r)
  if (w.state === 'circle' && w.t >= 0.7 && hypot(w.x - x - dx, w.y - y - dy) > 0.001) {
    if (!w.flipped && w.arc < 1.2) {
      w.turn *= -1
      w.flipped = true
    } else {
      state(w, 'chase')
      w.cd = 0
    }
  }
  // 接觸只約束野獸的位移，角色位移只受實際命中影響。
  const lim = w.state === 'strike' && w.M.shape === 'line' ? w.M.w / 2 + 0.44 + w.r * 0.2 : w.r + 0.5
  if (dist(w, p) < lim && !p.dodge && dist(w, p) < d) {
    const t = clamp((d - lim) / (d - dist(w, p)), 0, 1)
    w.x = lerp(x, w.x, t)
    w.y = lerp(y, w.y, t)
  }
  for (const other of b.mobs)
    if (
      w !== other &&
      other.hp &&
      dist(w, other) < w.r + other.r &&
      dist(w, other) < hypot(other.x - x, other.y - y)
    ) {
      w.x = x
      w.y = y
      break
    }
  w.h = ground(w.x, w.y)
  w.speed = hypot(w.x - x, w.y - y) / dt
  if (w.state === 'strike' && w.t > 0) strike(b, w)
}
export function tick(b, input = {}) {
  b.p.cwin = dec(b.p.cwin)
  if (input.key) b.pending.push(input.key)
  if (b.stop > 1e-8) {
    b.stop -= dt
    return false
  }
  if (!b.p.hp) return false
  b.time += dt
  for (const k in b.packs) b.packs[k] = dec(b.packs[k])
  player(b, input)
  b.mobs.forEach((w, i) => enemy(b, w, i))
  return true
}
