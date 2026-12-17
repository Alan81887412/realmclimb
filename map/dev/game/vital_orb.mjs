// 12-17 23:10 製作人：血／魔圓環「現在的很醜，可不可以做成真的是有血的感覺，不是低品質的顏色放在那」，
// 而且「數值直接寫在儀表上，右邊就不用再寫出來」。
// 做法：圓球裡畫一張小畫布（約 84 px，依螢幕倍率放大），每秒 30 張：
//   左半血、右半魔，液面是兩道正弦波疊出來的晃動水面；被打掉血時液面會晃（越大口晃越大、慢慢平息），
//   剛扣掉的那段先留一層淡色「殘影」再退下去；液體裡有慢慢翻動的暗紋與往上冒的小氣泡；
//   外層是玻璃球的明暗（邊緣暗、左上高光、右下反光）；數字寫在兩半中間。
// 每幀不新建物件（氣泡、暗紋都是預先配好的陣列）；分頁在背景或血魔球被藏起來時不畫。

const SIDES = [
  { // 生命：鮮紅 → 深血紅
    top: '#ff7a5c', mid: '#d4231f', deep: '#83090f', bottom: '#2c0205',
    glass: ['#22090b', '#060203'], line: 'rgba(255,196,170,.85)', ghost: 'rgba(255,226,200,.42)', blob: 'rgba(255,120,90,.16)',
    bubble: 'rgba(255,210,190,.38)',
  },
  { // 魔力：亮藍 → 深海藍
    top: '#8fd0ff', mid: '#2f78e6', deep: '#123a9e', bottom: '#040d2e',
    glass: ['#0a1022', '#020309'], line: 'rgba(190,226,255,.85)', ghost: 'rgba(210,236,255,.4)', blob: 'rgba(120,190,255,.16)',
    bubble: 'rgba(200,230,255,.4)',
  },
]

export function createVitalOrb(host) {
  const cv = document.createElement('canvas')
  cv.className = 'liquid'
  cv.setAttribute('aria-hidden', 'true')
  host.appendChild(cv)
  const g = cv.getContext('2d')
  let px = 0, size = 0, R = 0
  const st = SIDES.map((c, i) => ({
    c, f: 1, show: 1, ghost: 1, slosh: 0, cur: 0, max: 1, txt: '',
    phase: i * 2.1,
    bubbles: Array.from({ length: 7 }, () => ({ x: Math.random(), y: Math.random(), r: .5 + Math.random(), v: .05 + Math.random() * .07 })),
    blobs: Array.from({ length: 3 }, (_, k) => ({ a: k * 2.1 + i, s: .25 + .12 * k })),
  }))
  let low = false, t0 = performance.now(), last = t0, raf = 0, dirty = true

  function fit() {
    const w = cv.clientWidth || 84, d = Math.min(3, window.devicePixelRatio || 1)
    if (w * d === px) return
    px = Math.round(w * d); cv.width = cv.height = px
    size = px; R = px / 2; dirty = true
  }
  function set(hp, maxHp, mp, maxMp, isLow) {
    const v = [[hp, maxHp], [mp, maxMp]]
    for (let i = 0; i < 2; i++) {
      const s = st[i], [cur, max] = v[i], f = max > 0 ? Math.min(1, Math.max(0, cur / max)) : 0
      if (Math.abs(f - s.f) > .002) {
        // 掉血／扣魔：殘影從原本的高度慢慢退；回復則液面直接上升（不留殘影）
        if (f < s.f) s.ghost = Math.max(s.ghost, s.show)
        s.slosh = Math.min(1, s.slosh + Math.abs(f - s.f) * 5)
        s.f = f
      }
      if (cur !== s.cur || max !== s.max) { s.cur = cur; s.max = max; s.txt = String(cur) }
    }
    low = !!isLow
  }

  function wave(s, x, t, A) {
    return A * (Math.sin(x * 0.09 / (px / 84) + t * 2.2 + s.phase) * .65 + Math.sin(x * 0.21 / (px / 84) - t * 3.1 + s.phase * 1.7) * .35)
  }
  function drawSide(i, t, dt) {
    const s = st[i], c = s.c, left = i === 0
    s.show += (s.f - s.show) * Math.min(1, dt * 9)
    s.ghost = Math.max(s.show, s.ghost - dt * .55)
    s.slosh *= Math.exp(-dt * 1.4)
    const k = px / 84, A = (0.9 + s.slosh * 4.2) * k
    g.save()
    g.beginPath(); g.arc(R, R, R, 0, Math.PI * 2); g.clip()
    g.beginPath(); g.rect(left ? 0 : R, 0, R, size); g.clip()
    // 空的玻璃
    let gr = g.createRadialGradient(R, R * .8, R * .1, R, R, R)
    gr.addColorStop(0, c.glass[0]); gr.addColorStop(1, c.glass[1])
    g.fillStyle = gr; g.fillRect(0, 0, size, size)
    const x0 = left ? 0 : R, x1 = left ? R : size
    // 殘影（剛扣掉的那段）
    if (s.ghost > s.show + .004) {
      const yg = size * (1 - s.ghost)
      g.beginPath(); g.moveTo(x0, size)
      for (let x = x0; x <= x1; x += 2 * k) g.lineTo(x, yg + wave(s, x, t, A * .6))
      g.lineTo(x1, size); g.closePath(); g.fillStyle = c.ghost; g.fill()
    }
    // 液體
    const ys = size * (1 - s.show)
    if (s.show > .001) {
      g.beginPath(); g.moveTo(x0, size)
      for (let x = x0; x <= x1; x += 2 * k) g.lineTo(x, ys + wave(s, x, t, A))
      g.lineTo(x1, size); g.closePath()
      gr = g.createLinearGradient(0, Math.max(0, ys - 2 * k), 0, size)
      gr.addColorStop(0, c.top); gr.addColorStop(.22, c.mid); gr.addColorStop(.7, c.deep); gr.addColorStop(1, c.bottom)
      g.fillStyle = gr; g.fill()
      g.save(); g.clip()
      // 液體裡慢慢翻動的暗紋／亮紋
      g.globalCompositeOperation = 'lighter'
      for (const b of s.blobs) {
        const bx = R + Math.cos(t * b.s + b.a) * R * .45 * (left ? -1 : 1) * .6 + (left ? -R * .35 : R * .35)
        const by = ys + (size - ys) * (.45 + .3 * Math.sin(t * b.s * 1.3 + b.a))
        const rr = R * (.35 + .1 * Math.sin(t * .7 + b.a))
        const bg = g.createRadialGradient(bx, by, 0, bx, by, rr)
        bg.addColorStop(0, c.blob); bg.addColorStop(1, 'rgba(0,0,0,0)')
        g.fillStyle = bg; g.fillRect(bx - rr, by - rr, rr * 2, rr * 2)
      }
      g.globalCompositeOperation = 'source-over'
      // 氣泡：從底部慢慢往上冒，碰到液面就重新從底部出來
      g.fillStyle = c.bubble
      for (const b of s.bubbles) {
        b.y -= b.v * dt
        if (b.y < 0) { b.y = 1; b.x = Math.random(); b.r = .5 + Math.random() }
        const by = ys + (size - ys) * b.y, bx = x0 + 3 * k + (x1 - x0 - 6 * k) * b.x + Math.sin(t * 2 + b.x * 9) * 1.2 * k
        if (by < ys + 3 * k) continue
        g.beginPath(); g.arc(bx, by, b.r * 1.3 * k, 0, Math.PI * 2); g.fill()
      }
      g.restore()
      // 液面亮線
      g.beginPath()
      for (let x = x0; x <= x1; x += 2 * k) { const y = ys + wave(s, x, t, A); x === x0 ? g.moveTo(x, y) : g.lineTo(x, y) }
      g.lineWidth = 1.6 * k; g.strokeStyle = c.line; g.stroke()
    }
    g.restore()
  }
  function draw(now) {
    const dt = Math.min(.1, (now - last) / 1000), t = (now - t0) / 1000
    last = now
    fit()
    if (!size) return
    g.clearRect(0, 0, size, size)
    drawSide(0, t, dt)
    drawSide(1, t, dt)
    g.save()
    g.beginPath(); g.arc(R, R, R, 0, Math.PI * 2); g.clip()
    // 玻璃球明暗：邊緣暗
    let gr = g.createRadialGradient(R * .92, R * .82, R * .35, R, R, R)
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(.78, 'rgba(0,0,0,.18)'); gr.addColorStop(1, 'rgba(0,0,0,.62)')
    g.fillStyle = gr; g.fillRect(0, 0, size, size)
    // 低血量：邊緣一陣一陣泛紅
    if (low) {
      const a = .28 + .22 * Math.sin(t * 6)
      gr = g.createRadialGradient(R, R, R * .55, R, R, R)
      gr.addColorStop(0, 'rgba(255,0,0,0)'); gr.addColorStop(1, `rgba(255,40,30,${a.toFixed(3)})`)
      g.fillStyle = gr; g.fillRect(0, 0, size, size)
    }
    // 左上高光、右下反光
    gr = g.createRadialGradient(R * .62, R * .42, 0, R * .62, R * .42, R * .62)
    gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(.35, 'rgba(255,255,255,.16)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = gr; g.beginPath(); g.ellipse(R * .66, R * .46, R * .5, R * .3, -.5, 0, Math.PI * 2); g.fill()
    gr = g.createRadialGradient(R * 1.42, R * 1.55, 0, R * 1.42, R * 1.55, R * .4)
    gr.addColorStop(0, 'rgba(255,255,255,.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = gr; g.fillRect(0, 0, size, size)
    // 中線：細金線
    gr = g.createLinearGradient(0, 0, 0, size)
    gr.addColorStop(0, 'rgba(201,163,90,0)'); gr.addColorStop(.15, 'rgba(232,200,130,.95)'); gr.addColorStop(.85, 'rgba(232,200,130,.95)'); gr.addColorStop(1, 'rgba(201,163,90,0)')
    g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(R - 1.6 * (px / 84), 0, 3.2 * (px / 84), size)
    g.fillStyle = gr; g.fillRect(R - .8 * (px / 84), 0, 1.6 * (px / 84), size)
    g.restore()
    // 數字：寫在兩半中間（製作人的示意圖：左半 220、右半 92）
    const fs = Math.round(size * .2)
    g.font = `700 ${fs}px "Cinzel","Noto Serif TC",serif`
    g.textAlign = 'center'; g.textBaseline = 'middle'
    g.lineJoin = 'round'; g.lineWidth = fs * .24; g.strokeStyle = 'rgba(10,4,4,.85)'
    for (let i = 0; i < 2; i++) {
      const s = st[i], x = i ? R * 1.5 : R * .5, y = R * 1.02
      g.strokeText(s.txt, x, y)
      g.fillStyle = i ? '#eaf5ff' : '#fff1ec'; g.fillText(s.txt, x, y)
    }
  }
  function loop(now) {
    raf = requestAnimationFrame(loop)
    if (document.hidden || !cv.offsetParent) return
    // 約每秒 30 張就夠，液面才會順
    if (now - last < 32 && !dirty) return
    dirty = false
    draw(now)
  }
  raf = requestAnimationFrame(loop)
  addEventListener('resize', () => { px = 0 })
  return { set, canvas: cv, stop: () => cancelAnimationFrame(raf) }
}
