// 製作人核准後才改成 true。授權回跳與未綁定的既有角色仍留在原站。
const AUTO_REDIRECT = false
const target = 'https://realmclimb.pages.dev/'
const dismissed = 'realm.migration.dismissed'

export function migration({ linked, returned = false, redirect = AUTO_REDIRECT }) {
  if (location.hostname !== 'realmclimb.github.io' || document.getElementById('rcMove')) return
  if (redirect && !returned && (linked || !localStorage.getItem('rc_name'))) {
    // 不把 OAuth 參數、片段或測試參數轉給不同來源。
    location.replace(target)
    return
  }
  try { if (sessionStorage.getItem(dismissed)) return } catch {}
  const box = document.createElement('aside')
  box.id = 'rcMove'
  box.setAttribute('aria-label', '遊戲搬家')
  box.innerHTML = `
    <style>
      #rcMove{position:fixed;z-index:112;top:18px;left:50%;transform:translateX(-50%);box-sizing:border-box;
        max-width:min(480px,44vw);width:max-content;border:1px solid #d3aa68;border-radius:12px;
        background:#201c26f5;color:#fff4df;box-shadow:0 4px 16px #0006;padding:11px 40px 11px 15px;
        font:15px/1.55 system-ui,sans-serif;text-align:left;pointer-events:auto}
      body:has(#load) #rcMove{left:auto;right:3vw;top:12vh;transform:none;max-width:34vw}
      body:has(#load.ing) #rcMove,body.ccm #rcMove{display:none}
      /* 戰鬥血條、任務訊息及大地圖優先，結束後自動恢復，不改關閉狀態。 */
      body:not(:has(#load)):has(#cbTgt[style*="display: block"],#toast.show,.rcq-toast:not([hidden]),#mm.big,#chPanel:not([hidden]),#rcPanel:not([hidden])) #rcMove{display:none}
      #rcMove button,#rcMove a{display:inline-block;font:600 14px/1.5 system-ui,sans-serif;
        color:#ffe0a0;background:none;border:none;cursor:pointer;padding:4px 0;text-decoration:underline}
      #rcMove #moveBind{background:#edc480;color:#281c17;border-radius:6px;text-decoration:none;padding:5px 12px;margin:7px 15px 0 0}
      #rcMove #moveClose{position:absolute;right:3px;top:3px;width:32px;height:32px;font-size:22px;text-decoration:none}
      #rcMove :focus-visible{outline:2px solid white;outline-offset:2px}
    </style>
    ${linked ? '' : '<div>遊戲搬到新網址，訪客角色不會跟過去，請先在選單綁定 Google，再到新網址用同一帳號登入</div><button id="moveBind" type="button">綁定 Google</button>'}
    <a href="${target}" target="_blank" rel="noopener noreferrer">前往新網址</a>
    <button type="button" id="moveClose" aria-label="本次不再顯示">×</button>`
  document.body.append(box)
  for (const event of ['pointerdown','mousedown','click','keydown']) box.addEventListener(event, e => e.stopPropagation())
  let pending = false
  const observer = new MutationObserver(sync)
  function sync() {
    const title = document.getElementById('load')
    const launcher = document.getElementById('rcLauncher')
    const link = document.getElementById('linkGoogle')
    if (bind) bind.disabled = title ? !start || start.disabled : !launcher || !link || link.hidden
    if (title || document.body.classList.contains('ccm') || (bind && bind.disabled)) return
    observer.disconnect()
    if (pending) {
      // 進場後再讓玩家確認，避免創角或同步途中直接離站。
      launcher.click()
      link.focus()
    }
  }
  box.querySelector('#moveClose').onclick = () => {
    observer.disconnect()
    box.remove()
    try { sessionStorage.setItem(dismissed, '1') } catch {}
  }
  const bind = box.querySelector('#moveBind')
  const start = document.getElementById('bStart')
  if (!bind) return
  bind.onclick = () => {
    if (document.getElementById('load')) {
      pending = true
      start.click()
    } else {
      document.getElementById('rcLauncher').click()
      document.getElementById('linkGoogle').click()
    }
  }
  bind.title = '標題畫面會先進場，再由遊戲選單確認綁定'
  observer.observe(document.body, {childList:true, attributes:true, attributeFilter:['class']})
  if (start) observer.observe(start, {attributes:true, attributeFilter:['disabled']})
  sync()
}
