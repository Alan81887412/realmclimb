import { gait } from '../../animation/locomotion.mjs'
import { Motion } from '../../animation/root_motion.mjs'
import { ease, clock } from '../../animation/timing.mjs'
import { AI, MON } from '/js/core.js'
import { studio } from './film.mjs'
export function actor() {
  return { X: 0, Y: 0, r: 0.92, spec: { len: 2.87 }, head: 0 }
}
export async function movement(rig, render = true, probe = null, start = 0) {
  const clips = (await (await fetch('/map/dev/out/wolf_support.json')).json()).clips
  const wolf = actor(),
    sim = clock(),
    motion = new Motion(wolf, window.sweep),
    player = gait(THREE, rig, clips)
  const view = render ? studio(rig) : null
  const normal = MON.wolf.speed,
    rush = normal * AI.rush
  const keys = [
    [0, 0],
    [0.65, 0],
    [1.12, 1.6],
    [2.15, 1.6],
    [2.65, 3.1],
    [3.7, 3.1],
    [4.4, normal],
    [5.6, normal],
    [6.1, rush],
    [7.56, rush],
    [8.18, 3.2],
    [8.65, 1.65],
    [9.15, 0],
    [10, 0],
  ]
  const labels = [
    '待機',
    '起步',
    '一般走路 02',
    '加速',
    '小跑',
    '加速',
    '普通追擊',
    '加速',
    '遠距追擊',
    '減速',
    '小跑',
    '慢步收勢',
    '停止',
  ]
  let section = 0,
    dist = 0,
    v = 0,
    bank = 0
  function step(dt, i) {
    const t = i * dt
    if (section < keys.length - 2 && t >= keys[section + 1][0]) section++
    const [from, v0] = keys[section],
      [to, v1] = keys[section + 1]
    v = v0 + (v1 - v0) * ease((t - from) / (to - from))
    const h = 0.94 * ease((t - 6.32) / 1.14)
    bank += (((h - wolf.head) / dt) * 0.11 - bank) * (1 - Math.exp(-dt * 10))
    wolf.head = h
    dist += motion.move(Math.sin(h) * v * dt, Math.cos(h) * v * dt, dt, h)
  }
  const metrics = { gap: 0, above: 0, pitch: -90, drift: 0, speed: 0, stages: [] }
  return (i) => {
    dist = 0
    sim.advance(1 / 60, step)
    rig.root.position.set(wolf.X, 0, wolf.Y)
    rig.root.rotation.set(0, wolf.head, -bank, 'YXZ')
    const states = player.update(1 / 60, dist, 0)
    const t = (i + 1) / 60
    if (probe) probe(t, player, states)
    if (metrics.stages.at(-1) !== player.name) metrics.stages.push(player.name)
    metrics.speed = Math.max(metrics.speed, v)
    for (const s of states) {
      metrics.gap = Math.max(metrics.gap, -s.gap)
      if (!s.locked) continue
      metrics.drift = Math.max(metrics.drift, s.drift)
      metrics.above = Math.max(metrics.above, s.gap)
      metrics.pitch = Math.max(metrics.pitch, s.pitch)
    }
    const label = t >= 6.32 && t <= 7.46 ? '轉向' : labels[section]
    return render && i >= start
      ? view.draw(
          '灰狼　／　' + label,
          player.name + '　　　' + v.toFixed(2) + ' m/s　　行程 ' + motion.distance.toFixed(2) + ' m',
          t,
        )
      : metrics
  }
}
export async function checkMotion(rig) {
  const frame = await movement(rig, false)
  let report
  for (let i = 0; i < 600; i++) report = frame(i)
  if (
    report.speed !== MON.wolf.speed * AI.rush ||
    report.stages.join('/') !==
      'M_wolf_idle/M_wolf_walk_forward/wolf_trot/M_wolf_run_fight_forward/wolf_trot/M_wolf_walk_forward/M_wolf_idle' ||
    !(report.gap < 0.005 && report.above < 0.01 && report.pitch <= 8 && report.drift < 0.02)
  )
    throw Error(JSON.stringify(report))
  return report
}
