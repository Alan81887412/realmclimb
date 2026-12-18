// 把雙窗收到的封包餵給三版原始接收函式，沿用觀察端每一幀的時間與 Three.js 動畫時鐘。
import { readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
const THREE = createRequire(import.meta.url)(process.env.THREE || 'three')
const [, , dir] = process.argv
const sources = ['0c3371c', '3007e82', 'current'].map((ref) =>
  ref === 'current'
    ? readFileSync('mp/mp.js', 'utf8')
    : execFileSync('git', ['show', ref + ':map/mp/mp.js'], { encoding: 'utf8' }),
)
function replay(code, { samples, frames }) {
  const section = (a, b) => code.slice(code.indexOf(a), code.indexOf(b, code.indexOf(a)))
  let time = 0
  const clock = { now: () => time }
  const src = section('function ingest(', 'const angLerp') + section('function playAnim(', '/* ----------')
  const { ingest, animTick } = new Function(
    'performance',
    'H',
    `const AQ=8,NS=8,SEND_MS=100,INTERP_MS=150;function prepareAction(){}; ${src};return {ingest,animTick}`,
  )(clock, { THREE })
  const mix = new THREE.AnimationMixer(new THREE.Object3D())
  const lengths = Object.fromEntries(frames.map((f) => [f[2], f[6]]))
  const acts = {}
  for (const [name, duration] of Object.entries(lengths))
    acts[name] = mix.clipAction(new THREE.AnimationClip(name, duration, []))
  const r = {
    acts,
    mix,
    ns: 0,
    hd: 0,
    tx: [],
    ty: [],
    th: [],
    tf: [],
    tt: [],
    anim: { rs: -1, ts: 1, n: 'Idle' },
    aq: { h: 0, cnt: 0, n: [], t: [], ts: [], at: [], rs: [], once: [], blade: [] },
  }
  let i = 0
  return frames.map(([now, dt]) => {
    while (i < samples.length && samples[i][0] <= now) {
      const [at, ...s] = samples[i++]
      time = at
      ingest(r, s)
    }
    time = now
    animTick(r, now)
    mix.update(dt)
    return [r.anim.n, r.anim.rs, r.anim.ts, r.cur?.time, r.anim.once]
  })
}
for (const name of ['normal', 'weak']) {
  const data = JSON.parse(readFileSync(dir + '/' + name + '.json'))
  const clips = new Set(data.frames.map(f => f[2]))
  for (const clip of ['MH_A1','MH_A2','MH_A3','MH_HV','1H_Melee_Attack_Chop','Sword_Block','Dodge_Forward']) {
    if (!clips.has(clip)) throw Error(name+' 缺少片段 '+clip)
  }
  if (data.frames.at(-1)[2] !== 'Sword_Idle') throw Error(name+' 未收招')
  const runs = sources.map((s) => replay(s, data))
  writeFileSync(dir + '/' + name + '-replay.json', JSON.stringify(runs))
  for (const r of runs) {
    let same = 0,
      hold = 0,
      back = 0,
      max = 0,
      match = 0
    for (let i = 1; i < r.length; i++) {
      const [n, rs, ts, t] = r[i],
        p = r[i - 1]
      if (ts || p[2] || p[0] !== n || rs !== p[1] || t == null) continue
      const d = t - p[3]
      same++
      hold += Math.abs(d) < 0.00001
      back += d < -0.00001
      max = Math.max(max, Math.abs(d))
      match += Math.abs(t - data.frames[i][5]) < 0.00001
    }
    console.log(name, { same, hold, back, max, match })
    if (r === runs.at(-1) && (!same || back)) throw Error(name+' 未收到連續樣本或有倒播')
  }
}
