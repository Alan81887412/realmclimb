// T174 直接取遊戲的攤位表和排版函式做密集取樣。實際字型、畫布、橋與圖例另由 hud_pc.py 實景驗證。
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const html = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8')
function extract(from, to) {
  const start = html.indexOf(from), end = html.indexOf(to, start)
  assert.ok(start >= 0 && end > start, from)
  return html.slice(start, end)
}
const source = extract('const NPCS=[', '];') + '];\n' +
  extract('const KEYNPC=', 'function mmIcon') +
  extract('const mmShops=', '/* 大地圖圖例')

function layout() {
  // 保守按三個全形字各 40px。只記錄地名字框，無須在 Node 建立畫布。
  let label = null
  const mx = {
    save() {}, restore() {}, beginPath() {}, stroke() {}, moveTo() {}, lineTo() {}, strokeText() {},
    measureText() { return { width: 120 } },
    fillText(text, x, y) { label = { text, x, y } },
  }
  const place = new Function('mx', source + `
    const P={}, REG=[{n:'艾柏城',cx:561,cy:246}], MS=.4, WALKERS=[], mmCounts=new Map()
    const CL=(x,a,b)=>Math.max(a,Math.min(x,b))
    function mmIcon(){}
    let qMX,qMY
    return (x,y,id,round)=>{
      P.X=x;P.Y=y
      const target=NPCS.find(n=>n[0]===id)
      qMX=target?target[1]:NaN;qMY=target?target[2]:NaN
      const k=212/(110*MS),scale=round?MS*k:1,px=round?212:x,py=round?212:1100-y
      mmTarget(scale,round)
      mmKeyNpcs(scale,round?15:10,px-x*scale,py-(1100-y)*scale,round)
      if(round)mmRegionLabels(x*MS,(1100-y)*MS,k)
      return {pins:mmPins.slice(0,mmPinCount),px,py,qx:mmQx,qy:mmQy}
    }
  `)(mx)
  return (...args) => {
    label = null
    return { ...place(...args), label }
  }
}

for (const round of [true, false]) {
  test((round ? '小地圖' : '大地圖') + '城內商店圖示避開玩家、任務與其他攤位', () => {
    const place = layout(), r = (round ? 15 : 10) * 1.18
    for (const id of ['elaine', 'brock', 'ropev', null]) {
      for (let x = 465; x < 670; x += 3) for (let y = 145; y <= 340; y += 3) {
        const { pins, px, py, qx, qy, label } = place(x, y, id, round)
        if (!round) assert.equal(pins.length, 12)
        if (id) assert.ok(Math.hypot(px - qx, py - qy) >= (round ? 43.9 : 40.9))
        if (round && Math.hypot(x - 561, y - 246) * 212 / 110 <= 180) {
          assert.equal(label?.text, '艾柏城', [x, y, id].join(','))
          assert.ok(Math.hypot(Math.abs(label.x - px) + 66, Math.abs(label.y - py) + 24) <= 192.01)
        }
        for (let i = 0; i < pins.length; i++) {
          const p = pins[i]
          const distance = (u, v) => Math.hypot(p.x - u, p.y - v)
          assert.ok(distance(px, py) > r + 20.8)
          if (id) assert.ok(distance(qx, qy) > r + (round ? 21.6 : 17.28))
          if (round) assert.ok(distance(px, py) + r < 200)
          if (label) assert.ok(Math.abs(label.x - p.x) >= 85 || Math.abs(label.y - p.y) >= 43)
          for (let j = 0; j < i; j++) assert.ok(distance(pins[j].x, pins[j].y) > 2 * r)
        }
      }
    }
  })
}
