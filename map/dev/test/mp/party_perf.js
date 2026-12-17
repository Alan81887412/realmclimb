// 本機 party_test 專用。在頁面內計時，避免把 Playwright 往返算成按鍵處理時間。
(() => {
  const now = () => performance.now()
  const data = window.partyPerf = { frames: [], tasks: [], events: [], shots: [] }
  const obs = new PerformanceObserver(list => {
    for (const t of list.getEntries()) data.tasks.push([t.startTime, t.duration])
  })
  obs.observe({ type: 'longtask' })
  const raf = window.requestAnimationFrame.bind(window)
  let current
  window.requestAnimationFrame = fn => raf(t => {
    if (fn.name !== 'loop' || !data.device) return fn(t)
    const row = current = { start: now() }
    fn(t)
    row.end = now()
    current = null
    data.frames.push(row)
  })
  let action
  const start = () => { action = now(); setTimeout(() => { action = null }, 0) }
  addEventListener('keydown', e => { if (e.code === 'KeyP') start() }, true)
  addEventListener('rc:party', start, true)
  window.monitorParty = mode => {
    const r = __dbg.renderer, gl = r.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info')
    data.device = gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)
    data.version = gl.getParameter(gl.VERSION)
    const render = r.render, pixel = new Uint8Array(4)
    data.mode = mode
    r.render = function (...args) {
      if (mode === 'logic') return
      const before = now()
      render.apply(this, args)
      const submitted = now()
      // 只有診斷組讀回一個像素，強制等待這一幀的 WebGL 工作完成。
      if (mode === 'sync') gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
      if (current) Object.assign(current, { draw: before, submitted, done: now(), width: gl.drawingBufferWidth, height: gl.drawingBufferHeight })
    }
    const states = () => [!rcParty.hidden, !!rcPartyInv.querySelector('.card'), !rcPartyFrame.hidden]
    let old = states()
    const changes = new MutationObserver(() => {
      const state = states()
      state.forEach((on,i) => {
        if (old[i] !== on) data.events.push({ name: ['panel','invite','team'][i] + (on ? '+' : '-'), start: action, end: now() })
      })
      old = state
    })
    for (const el of [rcParty, rcPartyInv, rcPartyFrame]) changes.observe(el, { attributes:true, childList:true })
  }
})()
