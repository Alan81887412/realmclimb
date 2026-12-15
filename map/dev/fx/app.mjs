import { load } from './loader.mjs'
const $ = (id) => document.getElementById(id)
let stage,
  defs,
  defaults,
  id = 'cleave',
  old = false,
  playing = !location.search.includes('test'),
  frame = playing ? 0 : 17,
  rate = 1,
  stamp = 0,
  carry = 0
const schema = {
  color: ['主色'],
  accent: ['亮部'],
  life: ['持續時間 (s)', 0.08, 0.9, 0.01],
  width: ['寬度', 0.06, 1, 0.01],
  lead: ['提前起筆 (s)', 0, 0.26, 0.01],
  tail: ['收筆延遲 (s)', 0, 0.25, 0.01],
  arc: ['新月延伸 (m)', 0.5, 4.6, 0.02],
  sparks: ['命中火花', 0, 90, 1],
  spread: ['飛散速度', 1, 10, 0.1],
  glow: ['亮度', 0.2, 2, 0.05],
  radius: ['擴散半徑 (m)', 1, 6, 0.1],
  dust: ['煙塵', 0, 60, 1],
  rocks: ['碎石', 0, 64, 1],
  rays: ['裂紋', 3, 18, 1],
  embers: ['火舌密度', 1, 9, 1],
}
function panel() {
  $('params').replaceChildren()
  for (const [key, [name, min, max, step]] of Object.entries(schema)) {
    if (!defaults[id][key]) continue
    const el = document.createElement('label'),
      v = document.createElement('output'),
      input = document.createElement('input')
    el.append(name, v, input)
    if (step) Object.assign(input, { type: 'range', min, max, step })
    else input.type = 'color'
    input.value = v.value = defs[id][key]
    input.oninput = () => {
      defs[id][key] = step ? +input.value : input.value
      v.value = input.value
      old = false
      refresh()
    }
    $('params').append(el)
  }
}
function resize() {
  if (!stage) return
  const w = $('stage').clientWidth
  stage.resize(2 * Math.round(w / 2), $('stage').clientHeight)
  stage.render()
}
function status() {
  $('time').value = frame
  $('clock').textContent = String(frame).padStart(3, '0') + ' f　' + (frame / 60).toFixed(3) + ' s'
  $('info').textContent = '戰鬥 ' + stage.time.toFixed(3) + ' s　／　骨架 ' + stage.clip.toFixed(3) + ' s'
}
function refresh() {
  if (!stage) return
  stage.seek(frame, {
    id,
    old,
    low: !!+$('quality').value,
    hit: !!+$('hit').value,
    seed: +$('seed').value,
    tier: +$('tier').value,
  })
  $('marker').style.left = (Math.ceil(stage.at * 60) / 167) * 100 + '%'
  $('at').textContent = '判定 ' + stage.at.toFixed(2) + ' s'
  $('old').textContent = id === 'fireArc' ? '無元素' : '現版'
  $('old').classList.toggle('active', old)
  $('fresh').classList.toggle('active', !old)
  for (const b of $('moves').children) b.classList.toggle('active', b.dataset.id === id)
  $('description').textContent = {
    cleave: '沿 SW1 劍身採樣，疊加新月帶與命中火花。',
    quake: '衝擊環、放射裂紋、塵土與碎石。半徑只影響畫面。',
    judge: '落地金劍、光柱、雙環與裂紋。',
    reap: '沿劍身揮出銀白刃光，外緣標出 270°。',
    fireArc: '沿重斬動作展示火焰弧，僅供工作台預覽。',
  }[id]
  status()
}
function play(v) {
  playing = v
  $('play').textContent = v ? '暫停' : '播放'
  carry = 0
}
function seek(i) {
  if (!stage) return
  play(false)
  frame = Math.max(0, Math.min(167, i))
  stage.seek(frame)
  status()
}
async function boot() {
  stage = window.preview = null
  $('loading').hidden = false
  $('sex').disabled = true
  try {
    stage = await load($('stage'), $('sex').value)
    defaults ??= structuredClone(stage.definitions)
    if (defs) Object.assign(stage.definitions, defs)
    defs = stage.definitions
    resize()
    panel()
    refresh()
    play(playing)
    window.preview = stage
    $('loading').hidden = true
  } catch (e) {
    $('loading').textContent = e.message
    console.error(e)
  } finally {
    $('sex').disabled = false
  }
}
function loop(now) {
  if (stage && playing) {
    carry += Math.min(120, now - stamp) * 0.06 * rate
    if (carry >= 1) {
      frame = (frame + Math.floor(carry)) % 168
      carry %= 1
      stage.seek(frame)
      status()
    }
  }
  stamp = now
  requestAnimationFrame(loop)
}
$('old').onclick = () => {
  old = true
  refresh()
}
$('fresh').onclick = () => {
  old = false
  refresh()
}
$('play').onclick = () => play(!playing)
$('prev').onclick = () => seek(frame - 1)
$('next').onclick = () => seek(frame + 1)
$('time').oninput = (e) => seek(+e.target.value)
$('rate').onclick = () => {
  rate = rate === 1 ? 0.5 : 1
  $('rate').textContent = rate + '×'
}
$('sex').onchange = boot
for (const k of ['hit', 'quality', 'tier', 'seed']) $(k).onchange = refresh
$('restore').onclick = () => {
  if (defs) {
    defs[id] = structuredClone(defaults[id])
    panel()
    refresh()
  }
}
$('moves').onclick = (e) => {
  if (defs && e.target.dataset.id) {
    id = e.target.dataset.id
    panel()
    refresh()
  }
}
$('save').onclick = () => {
  if (!defs) return
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(defs, null, 2)], { type: 'application/json' }))
  a.download = 'presets.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
new ResizeObserver(resize).observe($('viewport'))
boot()
requestAnimationFrame(loop)
