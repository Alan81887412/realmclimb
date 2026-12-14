// 在獨立頁面執行，保留實際繪圖。逐格計時，不含等待載入及場景切換。
(async () => {
  const d = window.__dbg;
  const ready = () => new Set(d.MOBS.map(m => m.sp)).size >= 10 &&
    d.MOBS.filter(m => m.sp === 'wolf').length >= 3;
  for (let i = 0; !ready() && i < 600; i++) await new Promise(ok => setTimeout(ok,500));
  if (!ready()) throw Error('生物尚未載齊');
  d.manual(true);

  const names = ['stepMobs','cbUpdate','updTrees','updGrass','updLazy'];
  const hooks = [], rows = [];
  function stats(values) {
    values.sort((a,b) => a-b);
    return { median:(values[149]+values[150])/2, p95:values[284] };
  }
  function nearest() {
    let min = Infinity;
    for (const m of d.MOBS) min = Math.min(min,Math.hypot(m.X-d.P.X,m.Y-d.P.Y));
    return min;
  }
  function remote() {
    for (let x = 40; x < 1170; x += 40) for (let y = 200; y < 1070; y += 40) {
      const h = d.gridH(x,y);
      if (d.waterAt(x,y) > h || d.blocked(x,y,h,true)) continue;
      if (d.MOBS.some(m => Math.hypot(x-m.hx,y-m.hy) < 200+m.rad)) continue;
      d.teleport(x,y);
      if (nearest() > 190) return;
    }
    throw Error('找不到遠離生物的陸地');
  }
  try {
    for (const name of names) {
      const original = window[name];
      if (typeof original !== 'function') continue;
      const hook = { name, original, calls:0, ms:0 };
      const timed = function(...args) {
        const start = performance.now();
        try { return original.apply(this,args); }
        finally { hook.ms += performance.now()-start; hook.calls++; }
      };
      if (Reflect.set(window,name,timed) && window[name] === timed) hooks.push(hook);
    }
    // 圍攻放最後，避免戰鬥狀態影響其他場景。
    for (const scene of ['town','remote','wolves']) {
      if (scene === 'town') d.teleport(565,255);
      if (scene === 'remote') remote();
      if (scene === 'wolves') {
        d.teleport(250,385);
        d.cbSpawnWolves(3,'wolf');
      }
      const data = { frame:[], calls:[], triangles:[] };
      for (const h of hooks) {
        data[h.name] = [];
        h.calls = 0;
      }
      let minDistance = Infinity;
      const start = [d.P.X,d.P.Y];
      for (let i = 0; i < 300; i++) {
        for (const h of hooks) h.ms = 0;
        const t = performance.now();
        d.frame(1,1/30);
        data.frame.push(performance.now()-t);
        const info = d.renderer.info.render;
        data.calls.push(info.calls);
        data.triangles.push(info.triangles);
        for (const h of hooks) data[h.name].push(h.ms);
        minDistance = Math.min(minDistance,nearest());
        // 讓瀏覽器處理載入及繪圖佇列，等待時間不算入單格。
        if (i % 30 === 29) await new Promise(ok => setTimeout(ok,0));
      }
      if (scene === 'remote' && minDistance < 170) throw Error('遠景有生物進入顯示範圍');
      const row = { scene, start, minDistance, frames:300, unavailable:{} };
      for (const k of ['frame','calls','triangles']) row[k] = stats(data[k]);
      for (const name of names) {
        const h = hooks.find(h => h.name === name);
        row[name] = h?.calls ? stats(data[name]) : null;
        if (!h?.calls) row.unavailable[name] = h ? '逐格程式未呼叫此包裝函式' : 'window 無可替換函式';
      }
      rows.push(row);
      console.log('scn PERF '+JSON.stringify(row));
    }
    window.__perf = rows;
  } finally {
    for (const h of hooks) window[h.name] = h.original;
  }
})();
