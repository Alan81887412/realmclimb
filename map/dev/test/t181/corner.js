while (!window.__dbg?.creaturesReady) await new Promise((r) => setTimeout(r, 100))
window.RC_SAFE = window.RC_MODAL = false
let seed = 181
Math.random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
const m = MOBS.find((x) => x.sp === 'lynx')
MOBS.splice(0, MOBS.length, m)
Object.assign(m, {
  hide: false,
  X: 477.29368288032066,
  Y: 411.42195853013163,
  hx: 480,
  hy: 420,
  head: 5.658846217541708,
  avoid: true,
  turnBlocked: true,
  st: 'idle',
  t: 0.35,
  v1: 0,
  back: 0,
})
m.y = gridH(m.X, m.Y)
Object.assign(m.cb, { agg: false, returning: false, st: 'roam', hp: m.cb.max, introT: 0 })
P.X = 515
P.Y = 420
const trace = []
for (let i = 0; i < 1800; i++) {
  if (i === 0)
    for (let k = 0; k < 16; k++)
      trace.push([
        k,
        ...[0.01, 0.04, 0.1, 0.2, 0.5].map((d) =>
          roamStep(
            m,
            m.X + d * Math.sin(m.head + (k * Math.PI) / 8),
            m.Y + d * Math.cos(m.head + (k * Math.PI) / 8),
            true,
          ),
        ),
      ])
  stepMobs(1 / 30)
  if (i % 30 === 0) trace.push([i, m.X, m.Y, m.head, m.st, m.cb.st, m.turnBlocked])
}
return trace
