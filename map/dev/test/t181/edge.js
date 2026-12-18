while (!window.__dbg?.creaturesReady) await new Promise((r) => setTimeout(r, 100))
window.RC_MODAL = window.RC_SAFE = false
const all = MOBS.slice(),
  rows = []
let seed = 181
for (const m of all) {
  if (!m.cb || m.sp === 'lynx') continue
  MOBS.splice(0, MOBS.length, m)
  for (const gap of [45, 110]) {
    Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
    m.X = m.hx
    m.Y = m.hy
    m.head = 0
    m.st = 'idle'
    m.t = 0.6
    m.back = 0
    m.v1 = 0
    m.uT = undefined
    Object.assign(m.cb, { st: 'roam', agg: true, returning: false })
    P.X = m.X + gap
    P.Y = m.Y
    P.y = gridH(P.X, P.Y)
    let longest = 0,
      t = 0,
      held = 0
    for (let i = 0; i < 360; i++) {
      const x = m.X,
        y = m.Y
      stepMobs(1 / 30)
      navTick()
      mobSep()
      t = Math.hypot(m.X - x, m.Y - y) < 0.0001 ? t + 1 : 0
      longest = Math.max(t, longest)
      if (m.cb.st === 'roam' && m.cb.agg) held++
    }
    rows.push([all.indexOf(m), m.sp, gap, longest, held])
  }
}
return rows
