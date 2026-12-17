// 12-17 23:10 製作人：血／魔圓環「現在的很醜，可不可以做成真的是有血的感覺，不是低品質的顏色放在那」，數值直接寫在儀表上。
// 23:43 第一版被退：「數字字體很醜」「顏色很假、沒品質的感覺」（平塗漸層＋白色塑膠高光＋粗黑描邊數字）。第二版：
//   1. 液體本身：開場先用程式產生兩張 256×256 的「流紋貼圖」（多層雜訊＋區域扭曲，再套血液／魔力色階），
//      球裡用兩層不同角度、不同速度慢慢轉動、平移的流紋疊出濃稠液體翻攪的感覺；越往下越暗，靠近液面略亮。
//   2. 液面：兩道正弦波疊出的晃動水面，被打掉血時晃得比較大、慢慢平息；液面一條細亮線＋下方一條暗帶（表面張力感）。
//      剛扣掉的那段先留一層暗紅／暗藍殘影再退下去。
//   3. 玻璃：邊緣內側暗、左上弧形反光、右下淡淡的環境反光，沒有白色塑膠圓斑。
//   4. 數字：無描邊的乾淨字體＋柔和陰影，左血右魔。
// 每幀不新建陣列；分頁在背景或血魔球被藏起來時不畫；約每秒 30 張。

const SIDES = [
  { // 生命：深血紅
    ramp: [[0, [46, 2, 8]], [.3, [112, 8, 18]], [.55, [172, 18, 28]], [.8, [218, 42, 42]], [1, [250, 120, 100]]],
    glass: ['#1c1012', '#050304'], line: 'rgba(255,170,150,.75)', ghost: 'rgba(120,20,24,.55)', top: 'rgba(255,120,100,.22)',
  },
  { // 魔力：深海藍
    ramp: [[0, [4, 12, 44]], [.3, [14, 46, 134]], [.55, [30, 98, 212]], [.8, [74, 152, 246]], [1, [176, 218, 255]]],
    glass: ['#10131f', '#030407'], line: 'rgba(170,215,255,.75)', ghost: 'rgba(24,52,120,.55)', top: 'rgba(130,190,255,.22)',
  },
]

// ---- 流紋貼圖（只在開場做一次）----
function hash(x, y) { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967295 }
function vnoise(x, y, period) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy)
  const w = (i) => ((i % period) + period) % period
  const a = hash(w(xi), w(yi)), b = hash(w(xi + 1), w(yi)), c = hash(w(xi), w(yi + 1)), d = hash(w(xi + 1), w(yi + 1))
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}
function fbm(x, y, period) { let s = 0, a = .5, f = 1; for (let o = 0; o < 5; o++) { s += a * vnoise(x * f, y * f, period * f); a *= .5; f *= 2 } return s }
function swirlTexture(ramp) {
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N
  const x = c.getContext('2d'), img = x.createImageData(N, N), P = 6
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = i / N * P, v = j / N * P
    // 區域扭曲：讓紋路像被攪動過的濃稠液體
    const wx = fbm(u + 1.7, v + 9.2, P), wy = fbm(u + 8.3, v + 2.8, P)
    let t = fbm(u + 3.2 * wx, v + 3.2 * wy, P)
    t = Math.min(1, Math.max(0, (t - .3) / .4))
    let k = 0; while (k < ramp.length - 2 && t > ramp[k + 1][0]) k++
    const [t0, c0] = ramp[k], [t1, c1] = ramp[k + 1], f = Math.min(1, Math.max(0, (t - t0) / (t1 - t0)))
    const o = (j * N + i) * 4
    img.data[o] = c0[0] + (c1[0] - c0[0]) * f; img.data[o + 1] = c0[1] + (c1[1] - c0[1]) * f; img.data[o + 2] = c0[2] + (c1[2] - c0[2]) * f; img.data[o + 3] = 255
  }
  x.putImageData(img, 0, 0)
  return c
}

export function createVitalOrb(host) {
  const cv = document.createElement('canvas')
  cv.className = 'liquid'
  cv.setAttribute('aria-hidden', 'true')
  host.appendChild(cv)
  const g = cv.getContext('2d')
  let px = 0, size = 0, R = 0, k = 1
  const st = SIDES.map((c, i) => ({ c, tex: null, glass: null, shade: null, f: 1, show: 1, ghost: 1, slosh: 0, cur: 0, max: 1, txt: '', phase: i * 2.1 }))
  let low = false, t0 = performance.now(), last = t0, raf = 0, dirty = true, built = false

  function build() {
    if (built) return
    built = true
    for (const s of st) s.tex = swirlTexture(s.c.ramp)
  }
  let band, rim, pulse, shine, divider, font
  function fit() {
    const w = cv.clientWidth || 90, d = Math.min(3, window.devicePixelRatio || 1)
    if (Math.round(w * d) === px) return
    px = Math.round(w * d); cv.width = cv.height = px
    size = px; R = px / 2; k = px / 90; dirty = true
    // 漸層只在尺寸改變時重建。液面以平移、縮放套用單位漸層。
    for (const s of st) {
      s.glass = g.createRadialGradient(R, R * .75, R * .1, R, R, R)
      s.glass.addColorStop(0, s.c.glass[0]); s.glass.addColorStop(1, s.c.glass[1])
      s.shade = g.createLinearGradient(0, 0, 0, 1)
      s.shade.addColorStop(0, s.c.top); s.shade.addColorStop(.2, 'rgba(0,0,0,0)'); s.shade.addColorStop(1, 'rgba(0,0,0,.36)')
    }
    band = g.createLinearGradient(0, 0, 0, 7 * k)
    band.addColorStop(0, 'rgba(0,0,0,.28)'); band.addColorStop(1, 'rgba(0,0,0,0)')
    rim = g.createRadialGradient(R * .95, R * .85, R * .45, R, R, R)
    rim.addColorStop(0, 'rgba(0,0,0,0)'); rim.addColorStop(.8, 'rgba(0,0,0,.2)'); rim.addColorStop(1, 'rgba(0,0,0,.7)')
    pulse = g.createRadialGradient(R, R, R * .6, R, R, R)
    pulse.addColorStop(0, 'rgba(160,0,0,0)'); pulse.addColorStop(1, 'rgb(200,20,20)')
    shine = g.createLinearGradient(R * .3, R * .3, R * .9, R * .9)
    shine.addColorStop(0, 'rgba(255,255,255,.42)'); shine.addColorStop(1, 'rgba(255,255,255,0)')
    divider = g.createLinearGradient(0, 0, 0, size)
    divider.addColorStop(0, 'rgba(214,178,108,0)'); divider.addColorStop(.18, 'rgba(236,206,140,.9)'); divider.addColorStop(.82, 'rgba(236,206,140,.9)'); divider.addColorStop(1, 'rgba(214,178,108,0)')
    const fs = Math.round(size * .17)
    font = `600 ${fs}px "Noto Sans TC","PingFang TC","Microsoft JhengHei",system-ui,sans-serif`
  }
  function set(hp, maxHp, mp, maxMp, isLow) {
    for (let i = 0; i < 2; i++) {
      const s = st[i], cur = i ? mp : hp, max = i ? maxMp : maxHp, f = max > 0 ? Math.min(1, Math.max(0, cur / max)) : 0
      if (Math.abs(f - s.f) > .002) {
        if (f < s.f) s.ghost = Math.max(s.ghost, s.show)
        s.slosh = Math.min(1, s.slosh + Math.abs(f - s.f) * 5)
        s.f = f
      }
      if (cur !== s.cur || max !== s.max) { s.cur = cur; s.max = max; s.txt = String(cur) }
    }
    low = !!isLow
  }

  function wave(s, x, t, A) {
    const q = x / k
    return A * (Math.sin(q * .09 + t * 1.9 + s.phase) * .65 + Math.sin(q * .21 - t * 2.7 + s.phase * 1.7) * .35)
  }
  function surface(s, x0, x1, y, t, A) {
    g.beginPath(); g.moveTo(x0, size)
    for (let x = x0; x <= x1 + 1; x += 2 * k) g.lineTo(x, y + wave(s, x, t, A))
    g.lineTo(x1, size); g.closePath()
  }
  function drawSide(i, t, dt) {
    const s = st[i], c = s.c, left = i === 0
    s.show += (s.f - s.show) * Math.min(1, dt * 8)
    s.ghost = Math.max(s.show, s.ghost - dt * .5)
    s.slosh *= Math.exp(-dt * 1.3)
    const A = (.8 + s.slosh * 4) * k
    g.save()
    g.beginPath(); g.arc(R, R, R, 0, Math.PI * 2); g.clip()
    g.beginPath(); g.rect(left ? 0 : R, 0, R, size); g.clip()
    g.fillStyle = s.glass; g.fillRect(0, 0, size, size)
    const x0 = left ? 0 : R, x1 = left ? R : size
    if (s.ghost > s.show + .004) {
      surface(s, x0, x1, size * (1 - s.ghost), t, A * .5)
      g.fillStyle = c.ghost; g.fill()
    }
    const ys = size * (1 - s.show)
    if (s.show > .001) {
      surface(s, x0, x1, ys, t, A)
      g.save(); g.clip()
      // 兩層流紋：不同角度、速度慢慢轉動與平移
      for (let L = 0; L < 2; L++) {
        g.save()
        g.translate(R, R)
        g.rotate((L ? -1 : 1) * t * (L ? .05 : .035) + L * 1.9 + i)
        const sc = (L ? .55 : .36) * k
        g.scale(sc, sc)
        // 平移量取 256 的餘數，四張拼貼一定蓋滿（不用 createPattern：部分顯示卡上圖樣填色會失效、整顆變暗）
        g.translate(((Math.sin(t * .23 + L) * 30) % 256), ((-t * (L ? 6 : 4)) % 256))
        g.globalAlpha = L ? .38 : 1
        g.globalCompositeOperation = 'source-over'
        for (let ix = -2; ix < 2; ix++) for (let iy = -2; iy < 2; iy++) g.drawImage(s.tex, ix * 256, iy * 256)
        g.restore()
      }
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'
      // 越往下越暗、靠近液面略亮
      g.save(); g.translate(0, ys); g.scale(1, size - ys)
      g.fillStyle = s.shade; g.fillRect(0, -6 * k / (size - ys), size, 1 + 6 * k / (size - ys))
      g.restore()
      // 液面下方的暗帶
      g.translate(0, ys)
      g.fillStyle = band; g.fillRect(0, -4 * k, size, 12 * k)
      g.restore()
      // 液面細亮線
      g.beginPath()
      for (let x = x0; x <= x1 + 1; x += 2 * k) { const y = ys + wave(s, x, t, A); x === x0 ? g.moveTo(x, y) : g.lineTo(x, y) }
      g.lineWidth = 1.1 * k; g.strokeStyle = c.line; g.stroke()
    }
    g.restore()
  }
  function draw(now) {
    const dt = Math.min(.1, (now - last) / 1000), t = (now - t0) / 1000
    last = now
    fit(); build()
    if (!size) return
    g.clearRect(0, 0, size, size)
    drawSide(0, t, dt)
    drawSide(1, t, dt)
    g.save()
    g.beginPath(); g.arc(R, R, R, 0, Math.PI * 2); g.clip()
    // 球體：內側邊緣變暗（厚玻璃）
    g.fillStyle = rim; g.fillRect(0, 0, size, size)
    if (low) {
      const a = .22 + .18 * Math.sin(t * 5.5)
      g.globalAlpha = a; g.fillStyle = pulse; g.fillRect(0, 0, size, size); g.globalAlpha = 1
    }
    // 左上弧形反光（玻璃球面）：細長月牙，不是白色圓斑
    g.save()
    g.beginPath(); g.arc(R, R, R * .86, Math.PI * 1.05, Math.PI * 1.62); g.arc(R * 1.06, R * 1.08, R * .86, Math.PI * 1.58, Math.PI * 1.1, true); g.closePath()
    g.fillStyle = shine; g.fill()
    g.restore()
    // 右下環境反光
    g.beginPath(); g.arc(R, R, R * .9, Math.PI * .12, Math.PI * .45)
    g.lineWidth = 2 * k; g.strokeStyle = 'rgba(255,240,220,.16)'; g.lineCap = 'round'; g.stroke()
    // 中線：細金線＋暗邊
    g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(R - 1.5 * k, 0, 3 * k, size)
    g.fillStyle = divider; g.fillRect(R - .6 * k, 0, 1.2 * k, size)
    g.restore()
    // 數字：無描邊，乾淨字體＋柔和陰影
    g.font = font
    g.textAlign = 'center'; g.textBaseline = 'middle'
    g.save()
    g.shadowColor = 'rgba(0,0,0,.85)'; g.shadowBlur = 4 * k; g.shadowOffsetY = 1 * k
    for (let i = 0; i < 2; i++) {
      const s = st[i]
      g.fillStyle = i ? '#eef6ff' : '#fff4f1'
      g.fillText(s.txt, i ? R * 1.47 : R * .53, R * 1.04)
    }
    g.restore()
  }
  let loop = function (now) {
    raf = requestAnimationFrame(loop)
    if (document.hidden || !cv.offsetParent) return
    if (now - last < 32 && !dirty) return
    dirty = false
    draw(now)
  }
  // ---- 體力光環（12-18 製作人：金環外一圈細光，太低調看不到、太高調突兀都不行；比照血魔液體的風格）----
  // 琥珀金「液態光帶」：沿著環有流動的明暗紋（和液體同樣慢慢流動）、柔和外光；體力滿時淡出；
  // 低於 25% 或力竭時轉成橘紅熔岩色，做呼吸式明滅（和低血量球邊泛紅同一個節奏），不是硬閃。
  const sc = document.createElement('canvas')
  sc.className = 'stamina'
  sc.setAttribute('aria-hidden', 'true')
  host.appendChild(sc)
  const sg = sc.getContext('2d')
  let spx = 0, sf = 1, sshow = 1, sAlpha = 0, sTired = false, sLast = performance.now()
  function setStamina(f, tired) { sf = Math.min(1, Math.max(0, f)); sTired = !!tired }
  function drawStamina(now) {
    const dt = Math.min(.1, (now - sLast) / 1000), t = (now - t0) / 1000
    sLast = now
    const w = sc.clientWidth || 156, d = Math.min(3, window.devicePixelRatio || 1)
    if (Math.round(w * d) !== spx) { spx = Math.round(w * d); sc.width = sc.height = spx }
    const target = sf > .995 ? 0 : 1
    sAlpha += (target - sAlpha) * Math.min(1, dt * (target ? 6 : 2.5))
    sshow += (sf - sshow) * Math.min(1, dt * 10)
    sg.clearRect(0, 0, spx, spx)
    if (sAlpha < .01) return
    const C = spx / 2, kk = spx / 156, rr = C - 8 * kk, lw = 4 * kk
    const low = sTired || sshow < .25
    // 呼吸：低體力時 0.55～1 之間柔和起伏
    const breath = low ? .78 + .22 * Math.sin(t * 5.5) : 1
    sg.save(); sg.globalAlpha = sAlpha
    // 底軌：很淡的深色細環，讓空的部分也看得出份量
    sg.beginPath(); sg.arc(C, C, rr, 0, Math.PI * 2); sg.lineWidth = lw * .7; sg.strokeStyle = 'rgba(14,9,4,.28)'; sg.stroke()
    // 光帶：分成小段畫，每段顏色隨角度與時間流動
    const a0 = -Math.PI / 2, a1 = a0 + Math.PI * 2 * sshow, seg = Math.PI / 90
    const hot = low ? Math.min(1, (.25 - Math.min(sshow, .25)) / .25 + (sTired ? .6 : .3)) : 0
    sg.lineCap = 'butt'; sg.lineWidth = lw
    // 外光：整段只畫一次模糊（每小段都加模糊太耗效能）
    sg.shadowBlur = 7 * kk * breath; sg.shadowColor = low ? `rgba(255,96,40,${(.8 * breath).toFixed(3)})` : 'rgba(255,205,110,.6)'
    sg.globalAlpha = sAlpha * .9 * breath; sg.strokeStyle = low ? '#c8441c' : '#c8902e'
    sg.beginPath(); sg.arc(C, C, rr, a0, a1); sg.stroke()
    sg.shadowBlur = 0
    for (let a = a0; a < a1 - 1e-4; a += seg) {
      const e = Math.min(a1, a + seg * 1.15)
      const flow = .5 + .5 * Math.sin(a * 5 - t * 1.6) * Math.sin(a * 3.1 + t * .9)
      // 金：深琥珀→亮金；熔岩：深紅→橘
      const r = (1 - hot) * (190 + 60 * flow) + hot * (210 + 45 * flow)
      const g = (1 - hot) * (128 + 82 * flow) + hot * (56 + 70 * flow)
      const b = (1 - hot) * (40 + 70 * flow) + hot * (24 + 20 * flow)
      sg.strokeStyle = `rgb(${r | 0},${g | 0},${b | 0})`
      sg.globalAlpha = sAlpha * breath
      sg.beginPath(); sg.arc(C, C, rr, a, e); sg.stroke()
    }
    // 光帶中線一條細亮線（液面亮線的同款手法）
    sg.shadowBlur = 0; sg.globalAlpha = sAlpha * .55 * breath
    sg.beginPath(); sg.arc(C, C, rr - lw * .15, a0, a1); sg.lineWidth = lw * .28
    sg.strokeStyle = low ? 'rgba(255,200,150,.9)' : 'rgba(255,240,200,.9)'; sg.stroke()
    // 前端一顆小亮點
    if (sshow > .01 && sshow < .995) {
      const x = C + Math.cos(a1) * rr, y = C + Math.sin(a1) * rr
      // 不每幀新建漸層：用一顆帶外光的小圓點
      sg.globalAlpha = sAlpha; sg.shadowBlur = lw * 1.4; sg.shadowColor = low ? 'rgb(255,150,90)' : 'rgb(255,226,160)'
      sg.fillStyle = low ? 'rgb(255,200,160)' : 'rgb(255,248,222)'
      sg.beginPath(); sg.arc(x, y, lw * .55, 0, Math.PI * 2); sg.fill(); sg.shadowBlur = 0
    }
    sg.restore()
  }
  const loop0 = loop
  loop = function (now) { loop0(now); if (!document.hidden && sc.offsetParent && now - sLast >= 32) drawStamina(now) }
  raf = requestAnimationFrame(loop)
  addEventListener('resize', () => { px = 0; spx = 0 })
  return { set, setStamina, canvas: cv, stop: () => cancelAnimationFrame(raf) }
}
