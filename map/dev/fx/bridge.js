// 只在工作台的隔離頁內執行，遊戲啟動流程已在 titleGate 前截止。
if (typeof resize === 'function') removeEventListener('resize', resize)
await loadHero()
await ccHairWait()
await sw1Load()
if (!CCH || !CB.sword || !CB.sword.children.length) throw Error('創角或 SW1 載入失敗')
const legacy = new THREE.Group()
legacy.add(rockM, sparks, trail)
for (const c of CRES) legacy.add(c.m)
for (const f of FL) legacy.add(f.s)
for (const d of DUST) legacy.add(d.s)
for (const r of RINGS) legacy.add(r.m)
scene.clear()
scene.add(hero, legacy)
const cur = () => heroActs[heroCur]?.time || 0
// 換版本或倒帶時清除延時工作、粒子與淡入權重，避免前一次播放影響下一次。
let ringDelay = 0
function clearCast(id, tier, old) {
  splitOff()
  heroMix.stopAllAction()
  heroCur = ''
  CB.target = null
  CB.engagedT = 6
  CB.guardHeld = false
  CB.hop = CB.hs = 0
  CB.trailOn = false
  P.X = 600
  P.Y = 550
  P.y = 0
  P.head = Math.PI
  hero.position.setScalar(0)
  hero.rotation.set(0, 0, 0)
  hPlay('Sword_Idle', 0, 1, true)
  heroMix.update(0.3)
  LATER.length = 0
  CB.previewRing = null
  CB.previewGold = false
  ringDelay = 0
  for (const r of ROCK) {
    r.l = 0
    r.r.set(0, 0, 0)
    r.p.setScalar(0)
    r.v.setScalar(0)
  }
  for (const f of SP) f.l = 0
  for (const arr of [FL, DUST, RINGS]) for (const f of arr) f.t = f.L
  stepFx2(5)
  stepCresc(0)
  stepPillars(5)
  stepFlash(1)
  stepRings(1)
  stepSparks(1)
  trailPush(false, 0, 1)
  legacy.visible = old
  const S = tiered(SK[id], tier)
  CB.cast = { id, S, T: tier, t: 0, x0: P.X, y0: P.Y, dir: P.head, hitN: 0, done: !old }
  if (id === 'judge') {
    CB.cast.L = 3
    P.Y += 3
    hero.position.z = -3
  }
  hHold(heroActs[S.clip] ? S.clip : S.fb, 0, 0.06)
  heroMix.update(0)
  hero.updateMatrixWorld(true)
  return S
}
function poseFX(dt, old, real) {
  // 正式版用 60 毫秒的瀏覽器計時器。按錄影格數還原實時延遲，倒帶時可清除。
  if (CB.previewRing && (ringDelay += real) >= (CB.previewGold ? 0.07 : 0.06)) {
    ringFx(CB.previewRing, 3, CB.previewGold ? 0xfff4d0 : 0xfff0c0, true)
    CB.previewRing = null
  }
  if (CB.cast) stepCast(dt)
  heroMix.update(dt)
  gripTick()
  ccTick(dt)
  hero.position.set(0, CB.hop, 550 - P.Y)
  hero.userData.shadow.position.z = hero.position.z
  hero.updateMatrixWorld(true)
  if (old) {
    stepFx2(dt)
    stepPillars(dt)
    stepRings(real)
    stepFlash(real)
    stepSparks(real)
    trailPush(!!CB.trailOn, CB.cast?.S.col, dt)
  }
  return cur()
}
// 對應 skillHit 一般命中時的粒子與閃光。工作台不建立可受傷的敵人。
function impactFX(point, grade) {
  burst(
    point,
    [6, 12, 20, 28][grade],
    [0xb8c8d8, 0xfff0d0, 0xffd27a, 0xffc14a][grade],
    [4, 6, 8, 10][grade],
    [0.2, 0.26, 0.32, 0.38][grade],
  )
  flash(
    point,
    [0.45, 0.75, 1, 1.3][grade],
    [0xd8e8ff, 0xfff6e8, 0xffe0a0, 0xffd070][grade],
    [0.08, 0.1, 0.13, 0.16][grade],
  )
}
const studioFX = await import('./dev/fx/studio.mjs')
window.stage = await studioFX.setup({
  scene,
  renderer,
  hero,
  sword: CB.sword,
  clearCast,
  poseFX,
  impactFX,
  cbTime,
  hold(seconds) {
    CB.hs = Math.max(CB.hs, seconds)
  },
  legacy,
  sex: CCH.api.S.sex,
  SK,
  FEEL,
})
