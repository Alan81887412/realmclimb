async () => {
  const d = window.__dbg
  let seed = 184
  Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32
  const { CB, P } = d
  d.renderer.render = () => {}
  d.teleport(250, 385)
  d.frame(8, 1 / 30)
  const w = d.MOBS.find((o) => o.sp === 'wolf')
  const result = []
  for (const agi of [0, 30]) {
    if (agi && !__grow.alloc('agi', agi)) throw Error('敏捷配點失敗')
    for (const skill of [false, true]) {
      d.teleport(250, 385)
      d.cbSpawnWolves(1)
      Object.assign(w, { X: 250, Y: 387, hx: 250, hy: 387, y: d.gridH(250, 387), head: Math.PI })
      const c = w.cb
      Object.assign(c, { hp: 50000, max: 50000, agg: true, st: 'chase', immune: 0, t: 0, cd: 0 })
      CB.target = w
      CB.skCd.flurry = 0
      CB.gcd = 0
      const r = { agi, skill, stagger: 0, strikes: 0, longest: 0, casts: 0, hits: 0 }
      const h = CB.stats.hits
      let prev = '',
        length = 0
      for (let j = 0; j < 900; j++) {
        CB.st = 100
        CB.hp = 120
        CB.mp = 90
        d.cam.yaw = Math.atan2(w.X - P.X, w.Y - P.Y)
        if (skill && !CB.cast && !CB.skCd.flurry && d.trySkill('flurry')) r.casts++
        else if (!CB.cast) d.cbPress('atk')
        d.frame(1, 1 / 30)
        if (c.st === 'stag') {
          r.stagger++
          r.longest = Math.max(r.longest, ++length)
        } else length = 0
        if (c.st === 'strike' && prev !== 'strike') r.strikes++
        prev = c.st
        if (j % 40 === 0) await new Promise((resolve) => setTimeout(resolve, 0))
      }
      r.hits = CB.stats.hits - h
      r.st = c.st
      result.push(r)
    }
  }
  return result
}
