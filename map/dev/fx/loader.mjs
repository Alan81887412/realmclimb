// 在同源隔離頁取得正式創角和招式閉包。略去地圖建構，保留 stepCast 的骨架與舊效果。
export async function load(frame, sex) {
  const [game, bridge] = await Promise.all(
    ['../../index.html', './bridge.js'].map(async (p) => {
      const r = await fetch(p)
      if (!r.ok) throw Error('讀取失敗 ' + p)
      return r.text()
    }),
  )
  const cut = game.indexOf('await titleGate();')
  if (
    cut < 0 ||
    ![
      'localStorage.getItem(LOOKK)',
      'function gridH(X,Y){',
      'function sfx(kind,vol=1){',
      'setTimeout(()=>ringFx(g.clone(),3,0xfff0c0,true),60)',
    ].every((key) => game.includes(key))
  )
    throw Error('遊戲啟動接口已改變')
  const base = new URL('../../', location.href)
  frame.srcdoc =
    game
      .slice(0, cut)
      .replace('<head>', '<head><base href="' + base.href + '">')
      .replace('localStorage.getItem(LOOKK)', JSON.stringify(btoa(JSON.stringify({ sex }))))
      .replace("const OLD_FX=new URLSearchParams(location.search).has('oldfx');", 'const OLD_FX=true;')
      .replace('function gridH(X,Y){', 'function gridH(X,Y){return 0;')
      .replace('function tryMoveSwept(nx,ny){', 'function tryMoveSwept(nx,ny){P.X=nx;P.Y=ny;return true;')
      .replace('setTimeout(()=>ringFx(E(P.X,P.Y,g+.1),3,0xfff4d0,true),70)', '{CB.previewGold=true;CB.previewRing=E(P.X,P.Y,g+.1)}')
      .replace('function sfx(kind,vol=1){', 'function sfx(kind,vol=1){return;')
      .replace(
        'setTimeout(()=>ringFx(g.clone(),3,0xfff0c0,true),60)',
        'CB.previewRing=g',
      ) +
    '\ntry{' +
    bridge +
    '\n}catch(e){window.stageError=e.stack;console.error(e)}\n})();}\n</script></body></html>'
  for (let i = 0; i < 900; i++) {
    await new Promise((r) => setTimeout(r, 50))
    if (frame.contentWindow.stageError) throw Error(frame.contentWindow.stageError)
    if (frame.contentWindow.stage?.sex === sex) return frame.contentWindow.stage
  }
  throw Error('載入逾時，請確認 three.js r128 與創角資料')
}
