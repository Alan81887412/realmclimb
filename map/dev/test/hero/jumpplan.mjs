// 在儲存庫根目錄執行 node map/dev/test/hero/jumpplan.mjs，需 three@0.128.0。
// 只產生切段建議，不改片段、遊戲物理或輸入判定。
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { Quaternion, Vector3 } from 'three'

const map = new URL('../../../', import.meta.url)
const read = path => readFileSync(new URL(path, map), 'utf8')
const html = read('index.html')
const rawPath = 'dev/assets_src/hero_meshy/raw/H_Basic_Jump.json'
const raw = JSON.parse(read(rawPath)).H_Basic_Jump
const clips = JSON.parse(read('c/hero_meshy.json'))
const hipName = 'mixamorigHips.position'
const tracks = new Map(raw.tracks.map(t => [t.name, t]))
const hip = tracks.get(hipName)
const fps = Math.round((hip.times.length - 1) / raw.duration)
const idle = clips.MH_IDLE0.tracks.find(t => t.name === hipName)
assert.equal(fps, Math.round((idle.times.length - 1) / clips.MH_IDLE0.duration))
assert(hip.times.every((time,i) => Math.abs(time - i/fps) < 1e-4), '原片不是固定間隔')
const frame = i => hip.times[i]
const y = i => hip.values[i * 3 + 1]
const round = x => +x.toFixed(6)
const clamp = x => Math.max(0, Math.min(1, x))
const median = a => a.sort((x, y) => x - y)[a.length >> 1]

// 讀取一般跳躍，不能誤用戰鬥躍斬的 hop 或落地歸零值。
function number(pattern) {
  const match = html.match(pattern)
  assert(match && +match[1] > 0, '地圖物理程式已變更，請重新核對 ' + pattern)
  return +match[1]
}
assert.match(html, /function jump\(\)[^\n]*?P\.vy=JV0;P\.onG=false/)
const v0 = number(/const JV0=([\d.]+),/)
const g = number(/P\.vy\s*-=\s*([\d.]+)\s*\*\s*dt;\{const ny=P\.y\+P\.vy\*dt/)
const maxDt = number(/dt=Math\.min\(([\d.]+),raw\/1000\)/)
const apex = v0 / g

// 平地從相對高度 0 起跳，逐格照 step 的順序，保留浮點誤差。
function simulate(hz) {
  const dt = Math.min(1 / hz, maxDt)
  let v = v0, h = 0, peak = 0, n = 0
  do {
    v -= g * dt
    h += v * dt
    n++
    assert(Math.abs(h - (n * dt * v0 - g * dt * dt * n * (n + 1) / 2)) < 1e-8)
    peak = Math.max(peak, h)
  } while (h > 0)
  return { hz, frames: n, seconds: round(n * dt), peakM: round(peak) }
}

// 原片 1 m 尺度的單格位置是骨長，不能在量測離地時先丟掉。兩腳各自做前向運算。
function toe(side, i) {
  const pos = new Vector3(), q = new Quaternion(), offset = new Vector3(), rot = new Quaternion()
  for (const bone of ['Hips', side+'UpLeg', side+'Leg', side+'Foot', side+'ToeBase']) {
    const p = tracks.get('mixamorig'+bone+'.position')
    const r = tracks.get('mixamorig'+bone+'.quaternion')
    for (const t of [p,r]) assert(t.times.length === 1 || t.times[i] === frame(i))
    pos.add(offset.fromArray(p.values, p.times.length === 1 ? 0 : 3*i).applyQuaternion(q))
    q.multiply(rot.fromArray(r.values, r.times.length === 1 ? 0 : 4*i).normalize())
  }
  return pos.y
}
const frames = hip.times.map((_, i) => i)
const initial = frames.slice(0, fps + 1)
const stand = median(initial.map(y))
const toes = ['Left','Right'].map(side => frames.map(i => toe(side, i)))
const floor = toes.map(a => median(initial.map(i => a[i])))
// 至少有一腳在各自站立基準上方 2 cm 內視為接觸。從最高點往前、往後找最近接觸格。
const contact = i => toes.some((a,j) => a[i] <= floor[j] + .02)
const top = frames.reduce((a,b) => y(a) > y(b) ? a : b)
const off = frames.slice(0,top).reverse().find(contact)
const touch = frames.slice(top+1).find(contact)
const lowest = (a,b) => frames.slice(a,b+1).reduce((i,j) => y(i) < y(j) ? i : j)
const crouch = lowest(0,off), compress = lowest(touch,frames.length-1)
const recover = frames.find(i => i > compress && y(i) >= stand)
// 空中起點取離地至頂點的七成，延長滯空時只在頂點附近小幅往返。
const air = Math.round(off + .7 * (top - off))
const loopEnd = top + 2
assert(crouch < off && off < air && air < top && loopEnd < touch && touch < compress && compress < recover)
assert.equal(top - off, touch - top, '原片頂點不再位於離地與接觸中間，需重新擬合拋物線')

// 髖軌同時含跳高與屈身，兩者無法唯一分解。假設頂點回到站立髖高，接觸前後不扣。
const lift = y(top) - stand
function corrected(i) {
  const u = clamp((i - off) / (touch - off))
  return y(i) - 4 * lift * u * (1 - u)
}
assert(Math.abs(corrected(top) - stand) < 1e-9)
assert.equal(corrected(off), y(off))
assert.equal(corrected(touch), y(touch))

const segment = (name, first, last) => {
  assert(name !== 'MH_JUMP', '不可覆蓋衝刺躍斬')
  return { name, frames: [first,last], sourceS: [frame(first),frame(last)], durationS: round((last-first)/fps) }
}
const segments = [
  segment('MH_JUMP_START', crouch, air),
  segment('MH_JUMP_AIR', air, touch),
  segment('MH_JUMP_LAND', touch, recover),
]
const marker = i => ({
  frame: i, sourceS: frame(i), hipY: y(i), poseY: round(corrected(i)),
  toeY: toes.map(a => round(a[i])),
})
const risePart = .6
const impactS = .10, recoverS = .25, loopPeriod = .24
// 以相同物理順序試跑映射，落地當格先切段；換地形時由接入端處理混合。
function trace(hz, dropM) {
  const dt = Math.min(1/hz, maxDt)
  let v = v0, h = dropM, i = 0, last = crouch, looping = 0
  const samples = []
  while (true) {
    let F
    if (h <= 0 && i > 0) F = touch
    else if (v > 0) {
      const p = clamp(1 - v/v0)
      F = p <= risePart ? crouch + (air-crouch)*p/risePart
        : air + (top-air)*(p-risePart)/(1-risePart)
    } else {
      const w = v - g*dt/2, r = (w + Math.sqrt(w*w + 2*g*h))/g, D = apex-dt
      if (r > D) {
        const fade = clamp((r-D)/.08)
        F = top + (loopEnd-top)*Math.sin(Math.PI*(i*dt-apex)/loopPeriod)**2 * fade*fade*(3-2*fade)
        looping++
        assert(F >= top && F <= loopEnd)
      } else F = top + (touch-top)*clamp(1-r/D)
    }
    assert(F >= crouch && F <= touch && i < 1000)
    if (dropM === 0) assert(F >= last - 1e-8, '平地不可倒播')
    last = F
    samples.push(round(F))
    if (h <= 0 && i > 0) break
    v -= g*dt
    h += v*dt
    i++
  }
  assert.equal(last,touch)
  if (!dropM) assert.equal(i,simulate(hz).frames)
  else assert(looping > 0)
  return { hz, dropM, contactFrame: i, loopFrames: looping, sourceFrames: samples }
}

const rates = [20,30,60,90,120,144]
for (const hz of rates) {
  trace(hz,0)
  trace(hz,3)
}
const plan = {
  source: rawPath, fps, units: '秒、公尺；原片座標為 Meshy 1 m 尺度，格號從 0 起，含首尾。',
  physics: {
    v0, gravity: g, maxDt, apexS: round(apex), flightS: round(2*apex), peakM: round(v0*v0/(2*g)),
    discrete: 'v -= g*dt，再 y += v*dt。平地相對高度 y[n] = n*dt*(v0 - g*dt*(n+1)/2)。',
    samples: rates.map(simulate),
    limits: '使用傳入 step 的遊戲秒數。表內為固定步長、同高地面、無停頓；浮點誤差可差一格。實際落地以 P.onG 為準。',
  },
  detection: {
    method: '首秒左右腳趾各自取中位數，門檻加 0.02 m。頂點前最後接觸與頂點後首次接觸為扣高邊界。',
    toeBaseline: floor.map(round), crouch: marker(crouch), lastContact: marker(off),
    firstAir: marker(off+1), apex: marker(top), firstContact: marker(touch),
    compression: marker(compress), standAgain: marker(recover),
  },
  segments,
  mapping: {
    clock: '下列 F 為原片浮點格號。各段時間 = (F - 該段首格) / fps，按比例內插。只由成功的普通 jump() 啟動，物理立即生效。',
    rise: `上升時 p=clamp(1-P.vy/v0,0,1)。p≤${risePart} 時 START：F=lerp(${crouch},${air},p/${risePart})；之後 AIR：F=lerp(${air},${top},(p-${risePart})/(1-${risePart}))。起跳壓縮至第一段，不等預蹲結束才給初速。`,
    riseEndS: round(apex*risePart),
    fall: `下降時 h=max(0,P.y-腳下可站面高度)，w=P.vy-g*dt/2，r=(w+sqrt(w²+2*g*h))/g，D=v0/g-dt。若 r≤D，AIR：F=lerp(${top},${touch},clamp(1-r/D,0,1))。r 是固定 dt 估算的剩餘秒數，地面改變時不倒播。`,
    loop: `若 r>D（跳下高台），a 為過頂點後秒數，AIR：F=${top}+${loopEnd-top}*sin²(π*a/${loopPeriod})*smoothstep(0,0.08,r-D)。只在頂點附近往返，退出時回到頂點；不循環整個空中段。`,
    land: `首次重新 onG 立即切 LAND，重設落地計時 t=0。前 ${impactS} s：F=lerp(${touch},${compress},t/${impactS})；後 ${recoverS} s：F=lerp(${compress},${recover},clamp((t-${impactS})/${recoverS},0,1))，再交回待機或移動。`,
    interrupt: '遇樹頂提早下降時短淡入下降姿勢；不同高度提前落地時直接淡入 LAND。游泳、攀繩、戰鬥接管、傳送或再次起跳即退出原狀態。沒有跳躍片段時沿用原邏輯。',
  },
  examples: [trace(30,0),trace(30,3)],
  hip: {
    standY: stand, lift: round(lift), restY: .4316,
    formula: `先在原片扣高：u=clamp((i-${off})/${touch-off},0,1)，姿勢差 Δ=原髖Y-standY-4*lift*u*(1-u)，輸出 Y=standY+Δ。邊界外保留原髖Y。`,
    assumption: '首秒髖高中位數為原片站姿。以頂點姿勢差為零擬合離地拋物線，並非量得的根骨軌跡。屈膝、落地緩衝由原姿勢保留。',
    runtime: '輸出仍是絕對局部高度。男女各只乘一次身體靜止髖高 / 0.4316。0.4316 是縮放基準，不是原片站姿。世界高度只疊加 P.y，勿再加 hop 或原片升高。',
    samples: '以下為離地至接觸（含首尾）逐格建議局部 Y，切段前先套用，分段共用邊界格。',
    poseY: frames.slice(off,touch+1).map(i => round(corrected(i))),
  },
  integration: [
    '三段各給獨立 uuid，只留骨頭 quaternion 與 mixamorigHips.position；建議 x、z 清零，水平移動交給遊戲。四元數正規化並保持相鄰內積非負。',
    '沿用 heroSet 的男女載入流程。以手動時間驅動並夾住末格，不再乘舊版 1.3。修改普通跳躍保留條件，涵蓋頂點 vy=0 和著地恢復，避免當格被行走覆蓋。',
    'MH_JUMP 已是衝刺躍斬；Jump_Full_Short 仍供震地踏與舊版回退，勿全域替換。',
  ],
}
const dir = new URL('dev/out/', map)
mkdirSync(dir, { recursive: true })
writeFileSync(new URL('hero_jump_plan.json', dir), JSON.stringify(plan,null,2)+'\n')
console.log('已產生 hero_jump_plan.json', segments, plan.physics.samples)
