// 標題與載入期量 rAF 的實際節拍。取較快且成群的間距，跳過偶發短幀和漏掉的刷新。
// 不可拿遊戲中的平均 FPS 當螢幕上限，否則在 144 Hz 每兩次才畫一幀會被當成 72 Hz。
export function refreshHz(intervals) {
  const samples = intervals.filter(ms=>ms>=1 && ms<=40).sort((a,b)=>a-b)
  if (samples.length<16) return 0
  const step = samples[Math.floor(samples.length*.2)]
  let n=0, sum=0
  for (const ms of samples) {
    if (Math.abs(ms-step)<=Math.max(.25,step*.035)) {
      sum+=ms
      n++
    }
  }
  if (n<Math.max(12,samples.length*.35)) return 0
  const hz=1000*n/sum
  return Math.abs(hz-Math.round(hz))<.15 ? Math.round(hz) : hz
}

export function startRefresh() {
  const probe={hz:0}
  const times=new Float64Array(48)
  let last=0, count=0, rounds=0
  function sample(t) {
    if (document.hidden) { last=count=0 }
    else {
      if (last && t>last) times[count++]=t-last
      last=t
      if (count===times.length) {
        probe.hz=Math.max(probe.hz,refreshHz(times))
        count=0
        if (++rounds>=3 && (probe.hz || rounds>=6)) return
      }
    }
    requestAnimationFrame(sample)
  }
  requestAnimationFrame(sample)
  return probe
}

export const goal=(tier,hz)=>hz>0 ? Math.min(tier,hz*.95) : tier

// 每秒判斷是否持續吃緊，每五秒另算最慢 1% 的平均幀時間，口徑同 benchmark.mjs。
// 保留最慢的 64 幀，足以涵蓋每秒 1280 幀。不在動畫迴圈建立陣列或排序整段資料。
export function meter(tier, change, probe={hz:0}) {
  const tail = new Float64Array(64)
  let count, elapsed, n, time, slow, good, retry, probing, aligned, lockedSeconds
  let hz=probe.hz, target=goal(tier,hz)
  // 啟動時全程阻塞的保底。只認高度貼齊的常見低上限，不能覆蓋已量到的高更新率。
  let near60, near75
  function clear() {
    count = elapsed = lockedSeconds = 0
    tail.fill(0)
  }
  function pause() {
    clear()
    near60 = near75 = aligned = n = time = slow = good = 0
  }
  function reset() {
    pause()
    retry = 4
    probing = false
  }
  reset()
  function sample(ms) {
    if (!(ms > 0 && Number.isFinite(ms))) return
    if (hz!==probe.hz) {
      hz=probe.hz
      target=goal(tier,hz)
      pause()
    }
    if (!hz) {
      if (Math.abs(ms*60-1000)<10) near60++
      if (Math.abs(ms*75-1000)<10) near75++
    } else if (Math.abs(ms*hz-1000)<=30) aligned++
    let i = 63
    if (ms > tail[i]) {
      while (i && ms > tail[i-1]) {
        tail[i] = tail[i-1]
        --i
      }
      tail[i] = ms
    }
    count++
    elapsed += ms
    n++
    time += ms
    if (time >= 1000 - 1e-6) {
      const rate=n*1000/time
      if (!hz && ((near60>=n*.98 && Math.abs(rate-60)<.3) || (near75>=n*.98 && Math.abs(rate-75)<.375))) {
        probe.hz=near60>near75?60:75
        pause()
        return
      }
      near60=near75=0
      // 少數掉幀不能被其餘貼齊的幀掩蓋，仍要檢查整秒吞吐與下方的最慢 1%。
      const locked=hz>0 && aligned>=n*.95 && rate>=hz*.97
      if (locked) lockedSeconds++
      slow = !locked && rate < target - 1e-6 ? slow+1 : 0
      aligned = n = time = 0
    }
    if (slow < 5 && elapsed < 5000 - 1e-6) return
    const k = Math.min(64, Math.ceil(count / 100))
    let sum = 0
    for (let j = 0; j < k; j++) sum += tail[j]
    const low = 1000*k/sum
    const fps = 1000*count/elapsed
    // 上限低於回升門檻時，以穩定貼齊代替無法達到的 110%，試升失敗仍退避。
    const capped=hz>0 && hz<target*1.10 && lockedSeconds>=4 && fps>=hz*.98
    const headroom=(fps>=target*1.10-1e-6 || capped) && low>=Math.min(60,hz?hz*.95:60)
    clear()
    if (slow >= 5 || low < 50 - 1e-6) {
      good = slow = aligned = n = time = 0
      if (probing) retry = Math.min(24, retry*2)
      probing = false
      change(1)
    } else {
      if (probing && fps >= target && low >= 50) {
        probing = false
        retry = 4
      }
      good = headroom ? good+1 : 0
      if (good >= retry) {
        probing = change(-1)
        good = slow = aligned = n = time = 0
      }
    }
  }
  return { sample, pause, reset }
}

// 只在切檔或顯示器倍率改變時建表，略過硬體上限造成的相同級距。
export function levels(q, tiers, dpr) {
  const high = tiers.high, base = tiers[q]
  const list = [{ cloud:q, mirror:true, glow:q==='extreme', shadow:base.sm, ratio:Math.min(dpr,base.pr) }]
  function add(diff) {
    const last = list.at(-1)
    if (Object.keys(diff).some(key=>last[key]!==diff[key])) list.push({...last,...diff})
  }
  // 4060 Ti 暴雨 74 fps，先讓極限退至超高的 32 步與較小雲緩衝。
  if (q==='extreme') add({cloud:'ultra'})
  else add({cloud:'high'})
  add({mirror:false})
  add({glow:false})
  if (q==='extreme') {
    add({shadow:Math.min(base.sm,tiers.ultra.sm)})
    add({cloud:'high'})
  }
  add({shadow:Math.min(base.sm,high.sm)})
  const floor = Math.min(high.pr,dpr)
  for (let r=list[0].ratio; r>floor; r-=.25) add({ratio:Math.max(floor,r-.25)})
  return list
}

export function frameGuard(renderer, sun, tiers, initial, probe) {
  const menu = document.getElementById('rcSettings')
  const key = 'rc_frame_guard'
  let enabled = true
  try { enabled = localStorage.getItem(key)!=='0' } catch {}
  const label = document.createElement('label')
  label.className = 'rcRow'
  label.textContent = '自動保護（超高、極限）'
  const check = document.createElement('input')
  check.id = 'rcFrameGuard'
  check.type = 'checkbox'
  check.style.flex = 'none'
  check.checked = enabled
  label.append(check)
  document.getElementById('rcGpu').after(label)

  let q, dpr, plan, clock, index, skip, notified = false
  const api = { tick, select, current:null }
  function apply() {
    const state = api.current = plan[index]
    const s = sun.shadow
    if (s.mapSize.x!==state.shadow) {
      s.mapSize.set(state.shadow,state.shadow)
      s.map?.dispose()
      s.map = null
    }
    if (renderer.getPixelRatio()!==state.ratio) renderer.setPixelRatio(state.ratio)
    // 排除重建緩衝那一幀，以免把切換成本當作持續低幀。
    skip = true
  }
  function change(direction) {
    const next = index + direction
    if (next < 0 || next >= plan.length) return false
    index = next
    apply()
    if (!notified && direction>0) {
      notified = true
      const tip = document.createElement('div')
      tip.id = 'rcFrameNotice'
      tip.setAttribute('role','status')
      tip.style.cssText = 'position:fixed;right:18px;top:70px;max-width:22em;padding:10px 14px;color:#fff3d5;background:#251d19eb;border:1px solid #d6af65;border-radius:6px;pointer-events:none;z-index:85;font:15px/1.6 sans-serif'
      tip.textContent = '畫面較吃力，已自動調整部分效果；可在選單改用較低畫質'
      document.body.append(tip)
      setTimeout(()=>tip.remove(),6000)
    }
    return true
  }
  function select(name) {
    q = name
    dpr = devicePixelRatio
    index = 0
    plan = clock = api.current = null
    if (!tiers[q].plus) {
      document.getElementById('rcFrameNotice')?.remove()
      return
    }
    plan = levels(q,tiers,dpr)
    clock = meter(q==='extreme'?75:100,change,probe)
    apply()
  }
  function pause() {
    clock?.pause()
    skip = true
  }
  function tick(ms,active) {
    if (!clock) return
    if (devicePixelRatio!==dpr) select(q)
    if (!enabled) return
    if (!active || menu.open) { if (!skip) pause(); return }
    if (skip) { skip=false; return }
    clock.sample(ms)
  }
  check.onchange = ()=>{
    enabled = check.checked
    try { localStorage.setItem(key,enabled?'1':'0') } catch {}
    document.getElementById('rcFrameNotice')?.remove()
    select(q)
  }
  document.addEventListener('visibilitychange',pause)
  select(initial)
  return api
}
