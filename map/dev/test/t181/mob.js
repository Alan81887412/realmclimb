while (!window.__dbg?.creaturesReady) await new Promise((r) => setTimeout(r, 100))
window.RC_MODAL = false
window.RC_SAFE = false
const all = MOBS.slice(),
  rows = [],
  records = [],
  packs = [],
  dt = 1 / 30
let seed = 181
Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
const step = () => {
  stepMobs(dt)
  navTick()
  mobSep()
  PACK_T -= dt
  packPick()
}
const park = (x, y) => {
  P.X = x
  P.Y = y
  P.y = gridH(x, y)
}
for (const [i, m] of all.entries()) {
  m.hide = false
  const c = m.cb
  records.push([i, m.sp, regionAt(m.hx, m.hy).n, m.hx, m.hy, !!c, !!c?.noRespawn])
}
for (const hour of [12, 23]) {
  const date = new Date()
  date.setHours(hour, 0, 0, 0)
  Date.now = () => date.getTime()
  for (const mode of ['spawn', 'respawn', '110m', 'return']) {
    const groups = Map.groupBy(all, (m) => m.hx + ',' + m.hy)
    for (const group of groups.values()) {
      MOBS.splice(0, MOBS.length, ...group)
      const { hx, hy } = group[0]
      park(hx + 110, hy)
      if (mode === 'respawn')
        for (const m of group)
          if (m.cb && !m.cb.noRespawn)
            Object.assign(m.cb, { st: 'dead', t: 18, agg: false, returning: false })
      if (mode === '110m') for (let j = 0; j < 300; j++) step()
      if (mode === 'return') {
        for (const m of group) if (m.cb) Object.assign(m.cb, { agg: true, st: 'roam' })
        for (let j = 0; j < 210; j++) {
          park(hx + 19 + j / 10, hy)
          step()
        }
        park(hx + 110, hy)
        step()
      }
      if (mode !== 'return') park(hx + 38, hy)
      const runs = new Map()
      function end(m, j) {
        const a = runs.get(m)
        if (a)
          rows.push([
            hour,
            mode,
            all.indexOf(m),
            a.j,
            j - a.j,
            +a.x.toFixed(2),
            +a.y.toFixed(2),
            a.counts,
            j === frames,
          ])
        runs.delete(m)
      }
      let samples = 0,
        allIdle = 0,
        pair = 0,
        still = 0,
        overlap = 0
      const frames = mode === 'spawn' ? 1800 : 900
      for (let j = 0; j < frames; j++) {
        const xy = group.map((m) => [m.X, m.Y, m.head])
        step()
        if (
          group.length > 1 &&
          group.every((m) => !m.cb || (m.cb.st === 'roam' && !m.cb.agg && !m.cb.returning))
        ) {
          samples++
          if (group.filter((m) => m.st === 'idle' && m.restFor > 0).length > 1) overlap++
          const idle = group.filter((m) => m.st === 'idle' && m.t > 0).length
          if (idle === group.length) allIdle++
          if (idle > 1) pair++
          if (group.every((m, k) => Math.hypot(m.X - xy[k][0], m.Y - xy[k][1]) <= 0.0001)) still++
        }
        for (const [k, m] of group.entries()) {
          const [x, y, h] = xy[k],
            c = m.cb
          if (Math.hypot(m.X - x, m.Y - y) > 0.0001) {
            end(m, j)
            continue
          }
          if (!runs.has(m)) runs.set(m, { x, y, j, counts: {} })
          const counts = runs.get(m).counts
          const key = c?.returning
            ? 'return'
            : c && c.st !== 'roam'
              ? c.st
              : c?.agg
                ? 'agg'
                : m.st === 'idle'
                  ? 'idle'
                  : Math.abs(h - m.head) > 1e-6
                    ? 'turn'
                    : 'blocked'
          counts[key] = (counts[key] || 0) + 1
        }
      }
      packs.push([hour, mode, hx, hy, group.length, samples, allIdle, pair, still, overlap])
      for (const m of group) end(m, frames)
    }
  }
}
return { records, rows, packs }
