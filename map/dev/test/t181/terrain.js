while (!window.__dbg?.creaturesReady) await new Promise((r) => setTimeout(r, 100))
window.RC_SAFE = window.RC_MODAL = false
const list = MOBS.slice(),
  out = []
let seed = 181
Math.random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
const step = () => {
  stepMobs(1 / 30)
  navTick()
  mobSep()
  PACK_T -= 1 / 30
  packPick()
}
const park = (x, y) => {
  P.X = x
  P.Y = y
  P.y = gridH(x, y)
}
for (const [zone, X, Y] of [
  ['梅朵原', 300, 262],
  ['薩洛坡', 480, 420],
  ['萊特岬', 585, 352],
  ['伯恩溪谷', 370, 400],
]) {
  for (const sp of ['wolf', 'boar', 'deer', 'lynx']) {
    const m = list.find((o) => o.sp === sp),
      c = m.cb
    MOBS.splice(0, MOBS.length, m)
    for (const hour of [12, 23]) {
      const date = new Date(2026, 0, 1, hour, 2, 0)
      Date.now = () => +date
      setTide(tideNow(), true)
      for (const mode of ['spawn', 'respawn', '110m', 'return']) {
        if (sp === 'lynx' && mode === 'respawn') continue
        let found = false
        for (let r = 0; !found && r <= 35; r += 2)
          for (let i = 0; i < 12; i++) {
            const x = X + r * Math.sin((i * Math.PI) / 6),
              y = Y + r * Math.cos((i * Math.PI) / 6),
              h = gridH(x, y)
            if (waterAt(x, y) >= h || slopeAt(x, y) > 0.55 || !mobFree(x, y, m, 0, h + 0.05)) continue
            m.X = m.hx = x
            m.Y = m.hy = y
            m.y = h
            found = true
            break
          }
        if (!found) throw Error(zone + ' ' + sp)
        Object.assign(m, {
          hide: false,
          st: 'idle',
          head: 0,
          v1: 0,
          t: 1,
          back: 0,
          uT: undefined,
          turnBlocked: false,
          restFor: 0,
          stillT: 0,
          avoid: false,
        })
        Object.assign(c, {
          agg: false,
          returning: false,
          startled: false,
          route: null,
          hp: c.max,
          st: 'roam',
          t: 0,
          vx: 0,
          vy: 0,
          lift: 0,
        })
        park(m.X + 35, m.Y)
        if (mode === 'respawn') {
          c.st = 'dead'
          c.t = 18
          step()
          if (c.st === 'dead') throw Error('重生失敗')
        }
        if (mode === '110m') {
          park(m.X + 110, m.Y)
          for (let i = 0; i < 300; i++) step()
          park(m.X + 35, m.Y)
        }
        let chase = 0,
          home = 0
        if (mode === 'return') {
          c.agg = true
          for (let i = 0; i < 210; i++) {
            park(m.X + 17, m.Y)
            step()
            if (c.st === 'chase') chase++
          }
          park(m.X + 110, m.Y)
          step()
        }
        const runs = []
        let frames = 0,
          why = {},
          x0,
          y0
        function end(j) {
          if (frames) runs.push([j - frames, frames, why, x0, y0, j === 900])
          frames = 0
          why = {}
        }
        for (let j = 0; j < 900; j++) {
          const x = m.X,
            y = m.Y,
            h = m.head
          step()
          if (c.returning) home++
          if (Math.hypot(m.X - x, m.Y - y) > 0.0001) {
            end(j)
            continue
          }
          if (!frames) {
            x0 = +x.toFixed(2)
            y0 = +y.toFixed(2)
          }
          frames++
          const k = c.returning
            ? 'home'
            : c.st !== 'roam'
              ? c.st
              : c.agg
                ? 'agg'
                : m.st === 'idle'
                  ? 'idle'
                  : Math.abs(h - m.head) > 1e-6
                    ? 'turn'
                    : 'blocked'
          why[k] = (why[k] || 0) + 1
        }
        end(900)
        out.push([zone, sp, hour, mode, tide, chase, home, runs])
      }
    }
  }
}
return out
