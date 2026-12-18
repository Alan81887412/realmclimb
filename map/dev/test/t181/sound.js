const get = window.fetch,
  hold = new Promise((r) => (window.release181 = r))
window.fetch = async (...args) => {
  if (String(args[0]).includes('/elite_')) await hold
  return get(...args)
}
await setupControls()
buildTextures()
buildTerrain()
let seed = 181
Math.random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
await audioReady
const a = acx(),
  wait = (ms) => new Promise((r) => setTimeout(r, ms))
await a.resume()
await a.audioWorklet.addModule(
  URL.createObjectURL(
    new Blob(
      [
        `
class Watch extends AudioWorkletProcessor{
 process(i){
 const b=i[0]
 for(let k=0;k<(b[0]?.length||0);k++)if(b.some(x=>Math.abs(x[k])>=.0001)){
 this.port.postMessage((currentFrame+k)/sampleRate)
 return false
 }
 return true
 }
}
registerProcessor('watch',Watch)`,
      ],
      { type: 'text/javascript' },
    ),
  ),
)
const calls = [],
  next = new WeakMap(),
  con = AudioNode.prototype.connect,
  start = AudioBufferSourceNode.prototype.start
let event, zero, ctx0
function begin(name) {
  zero = performance.now()
  ctx0 = a.currentTime
  event = { name, t: zero, state: a.state, sources: [] }
  calls.push(event)
}
function watch(target, row) {
  const tap = new AudioWorkletNode(a, 'watch')
  con.call(target, tap)
  tap.connect(a.destination)
  const wall = zero,
    clock = ctx0
  tap.port.onmessage = ({ data }) => {
    row.pcm = (data - clock) * 1000
    row.notify = performance.now() - wall
    try {
      target.disconnect(tap)
    } catch {}
    tap.disconnect()
  }
}
AudioNode.prototype.connect = function (to, ...args) {
  next.set(this, to)
  return con.call(this, to, ...args)
}
AudioBufferSourceNode.prototype.start = function (...args) {
  if (event) {
    const row = {
      scheduled: args[0] || a.currentTime,
      file: srcMap.get(this.buffer),
      duration: this.buffer.duration,
      request: performance.now() - zero,
      loop: this.loop,
    }
    event.sources.push(row)
    const first = next.get(this),
      second = next.get(first)
    if (first) watch(this.loop ? first : second instanceof GainNode ? second : first, row)
  }
  return start.apply(this, args)
}
window.RC_MODAL = window.RC_SAFE = false
document.getElementById('bSfx')?.classList.add('on')
document.getElementById('load').remove()
const m = { sp: 'wolf', X: P.X + 3, Y: P.Y, cb: { mats: [], flash: 0, rcP: 0 }, r: 0.7 }
window.tests = async () => {
  for (let j = 0; j < 4; j++) {
    CB.hurt = null
    CB.st = 100
    CB.dodge = null
    begin('Space')
    window.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, code: 'Space', key: ' ' }))
    window.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, code: 'Space', key: ' ' }))
    event.trigger = !!CB.dodge
    await wait(800)
    begin('impact')
    impact(m, FEEL.light, 1, 0, 'hit', false, false)
    await wait(800)
    begin('hurt')
    if (window.full181) {
      Object.assign(CB, { hp: 100, dodgeI: 0, iframe: 0, dodge: null })
      event.trigger = hurtHero(5, m, false)
    } else {
      sfx('hurt')
      heroOuch()
    }
    await wait(800)
    for (const sp of ['wolf', 'boar']) {
      begin(sp)
      if (window.full181) {
        const target = {
          ...m,
          sp,
          cb: { ...m.cb, ...MOBCB[sp], st: 'roam', agg: false, capW: 0, capT: 1, mcd: {}, immune: 0 },
        }
        CB.mode = true
        cbMob(target, 1 / 30)
        event.trigger = target.cb.st
      } else mobCry({ ...m, sp })
      await wait(1250)
    }
  }
  if (window.full181) return
  begin('meadow')
  P.X = 280
  P.Y = 220
  window.__rcZone = '梅朵原'
  RCA.startMusic()
  await wait(5200)
  begin('battle')
  CB.blade.p = 1
  CB.fightT = 2.5
  await wait(2300)
  begin('end')
  CB.fightT = 0
  await wait(3000)
  window.release181 && (await window.release181())
  begin('salo')
  window.__rcZone = '薩洛坡'
  await wait(4500)
  begin('smith')
  P.X = 605
  P.Y = 286
  await wait(2000)
  P.X = 280
  P.Y = 220
  await wait(2100)
  begin('river')
  P.X = 370
  P.Y = 400
  await wait(2000)
  begin('rift')
  P.X = 925
  P.Y = 1092
  await wait(2000)
  begin('suspend')
  await a.suspend()
  const t = performance.now()
  while (a.state === 'suspended' && performance.now() - t < 1500) await wait(2)
  event.resume = performance.now() - t
  event.after = a.state
  await wait(250)
}
window.logs = calls
window.suspend181 = () => a.suspend()
window.state181 = () => a.state
document.addEventListener('visibilitychange', () => {
  begin(document.visibilityState)
  if (!document.hidden) {
    watch(next.get(RCA.effectsOutput(a)), event)
  }
})
return [RCA.ready, sfxOn(), a.state]
