// node dev/docs/t184/sim.mjs [每格場數]
import * as old from '../../../../js/core.js'
import * as act from '../../game/act_stats.mjs'
import { rollKill } from '../../game/loot.mjs'
import { readFileSync } from 'node:fs'
// 直接讀地圖技能資料，不載入 DOM 或 Three。
const source = readFileSync(new URL('../../combat/combat.js', import.meta.url), 'utf8')
const skills = Object.fromEntries(
  ['cleave', 'dash', 'quake', 'blade', 'fire', 'pierce', 'flurry'].map((id) => {
    const row = source.match(new RegExp('\\n ' + id + ':\\{name:[^}]+'))[0]
    return [id, Object.fromEntries([...row.matchAll(/(\w+):([.\d]+)/g)].map((m) => [m[1], Number(m[2])]))]
  }),
)
for (const s of Object.values(skills)) if (!s.cd || !s.cast || !s.dmg || !s.mp || !s.at) throw Error('技能資料不完整')
const count = Number(process.argv[2] || 10000)
function rng(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32
}
function simulate(core, key, pts, lynx, ids, level = 5, cut = null, refund = false) {
  const st = old.baseStats()
  if (key === 'supported') {
    st.agi += 20
    st.acc += 10
  } else st[key] += pts
  const d = core.derive(st, level)
  const speed = d.atkSpeed,
    diff = (lynx ? 5 : 4) - level
  const choices = ids.map((id) => {
    const S = skills[id],
      cast = id === 'fire' ? d.castMul : 1 / speed
    return {
      id,
      cost: S.mp,
      cd: core === old ? S.cd : act.cooldown(S, cut ?? d.cooldownCut),
      cast: S.cast * cast,
      hit: S.at * cast,
      gap: (S.gap || 0) * cast,
      n: S.n || 1,
      dmg: S.dmg * act.skillPower(id, d, st.end),
      chance: id === 'dash' ? 1 : d.crit * (id === 'blade' ? 2 : 1),
    }
  })
  let seconds = 0,
    deaths = 0,
    casts = 0
  for (let i = 0; i < count; i++) {
    const rand = rng(169 + Math.imul(i, 7919)),
      incoming = rng(184 + Math.imul(i, 104729))
    let killTime = 0,
      hp = lynx ? 2072 : 166,
      t = 0,
      gcd = 0,
      nextSt = 0,
      stamina = d.maxSt,
      mana = d.maxMp
    for (const s of choices) s.ready = 0
    function advance(dt) {
      stamina = Math.min(d.maxSt, stamina + Math.max(0, t + dt - Math.max(t, nextSt)) * 11)
      mana = Math.min(d.maxMp, mana + dt * d.mpRegen)
      t += dt
    }
    function damage(hit, p, at) {
      hp -= Math.round(hit * old.lvDeal(diff) * (rand() < p ? 1.6 : 1))
      if (hp <= 0) killTime = t + at
    }
    while (hp > 0) {
      const s = t >= gcd && choices.find((a) => a.ready <= t && a.cost <= mana)
      if (s) {
        casts++
        mana -= s.cost
        s.ready = t + s.cd
        gcd = t + 1
        for (let j = 0; j < s.n && hp > 0; j++)
          damage(s.dmg * (s.id === 'flurry' && j === 3 ? 1.6 : 1), s.chance, s.hit + j * s.gap)
        advance(s.cast)
      } else if (stamina + 1e-8 >= 25 * d.stCost) {
        for (let j = 0; j < 3 && hp > 0; j++) {
          stamina -= (j === 2 ? 11 : 7) * d.stCost
          nextSt = t + 0.7
          if (rand() >= d.miss) damage((j === 2 ? 22 : 12) * d.dmgMul, d.crit, [0.22, 0.2, 0.3][j] / speed)
          else if (refund) stamina += (j === 2 ? 11 : 7) * d.stCost
          advance([0.39, 0.38, 0.64][j] / speed)
        }
      } else if (!ids.length) advance(Math.max(0, nextSt - t) + (d.maxSt - stamina) / 11)
      else advance(0.1)
    }
    // 固定壓力，不讓倒地截斷輸出時間。獨立隨機流，以免出招次數決定受擊。
    seconds += killTime
    let health = d.maxHp
    for (let u = 1; u < killTime; u += lynx ? 3 : 1.8) {
      if (incoming() < 0.1) health -= Math.round((lynx ? 86 : 25) * old.lvHurt(diff) * d.defMul)
    }
    deaths += Number(health <= 0)
  }
  return [seconds / count, (100 * deaths) / count, casts / count].map((x) => x.toFixed(2))
}
const mix = ['dash', 'cleave', 'quake', 'blade', 'flurry']
const grid = [
  ['str', 0],
  ...old.STAT_KEYS.flatMap((k) => [
    [k, 10],
    [k, 30],
  ]),
  ['supported', 30],
]
console.log(
  '屬性 點數',
  ...['舊', '新'].flatMap((v) =>
    ['狼秒/倒地%/施放', '王秒/倒地%/施放', '純三連狼', '純三連王', '六級火球王'].map((s) => v + s),
  ),
)
for (const [k, n] of grid) {
  const row = []
  for (const core of [old, act]) {
    for (const boss of [false, true]) row.push(simulate(core, k, n, boss, mix).join('/'))
    for (const boss of [false, true]) row.push(simulate(core, k, n, boss, [])[0])
    row.push(simulate(core, k, n, true, ['fire', 'dash', 'cleave', 'quake', 'blade'], 6)[0])
  }
  console.log(k, n, ...row)
}
console.log('冷卻減幅 五招 單重斬 六級火球，依序為王秒/倒地%/施放')
for (const cut of [0, 0.15, 0.18, 0.24, 0.3, 0.36, 0.42]) {
  console.log(
    'cut',
    cut,
    ...[mix, ['cleave'], ['fire', 'dash', 'cleave', 'quake', 'blade']].map((ids) =>
      simulate(act, 'int', 30, true, ids, ids.includes('fire') ? 6 : 5, cut).join('/'),
    ),
  )
}
for (const n of [0, 10, 30])
  for (const sp of ['wolf', 'lynx']) {
    const d = act.derive({ ...old.baseStats(), luk: 5 + n }, 5),
      rand = rng(169),
      items = {}
    let gold = 0
    for (let i = 0; i < 100000; i++) {
      const kill = rollKill(sp, sp === 'wolf' ? 4 : 5, sp === 'lynx', d.luck, rand)
      gold += kill.gold
      for (const [id] of kill.items) items[id] = (items[id] || 0) + 1
    }
    console.log(sp, n, gold / 100000, items)
  }

// 僅供製作人比較。單目標失手全退當刀耗體，正式遊戲未套用。
for (const pts of [10, 30]) {
  const times = []
  for (const ids of [mix, []])
    for (const boss of [false, true]) {
      times.push(simulate(act, 'agi', pts, boss, ids, 5, null, true)[0])
    }
  console.log('退體假設', pts, '混合狼/王、純三連狼/王', ...times)
}
