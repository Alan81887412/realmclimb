// 12-16 凌晨 Claude：聊天介面（製作人：沒有和其他玩家對話的功能，萬獸原野那版有）。
// - 左下聊天紀錄：最近 6 行，8 秒沒新訊息就淡掉；滑鼠移上去或打字時恢復。
// - 按 Enter 開輸入框（會先放開滑鼠視角），Enter 送出、Esc 取消；送出走 window.RC_CHAT.say（mp/mp.js，presence 的 say 欄位）。
// - 沒連上多人時也能打字，只會顯示在自己畫面上並提示「目前沒有其他玩家在線」。

export function mountChat({ blocked, sync }) {
  const box = document.createElement('div')
  box.id = 'rcChat'
  box.innerHTML = '<div class="log" aria-live="polite"></div><input class="in" maxlength="80" placeholder="輸入訊息，Enter 送出、Esc 取消" hidden>'
  document.body.appendChild(box)
  const log = box.querySelector('.log')
  const input = box.querySelector('.in')
  let fadeT = 0

  function wake() {
    box.classList.add('awake')
    clearTimeout(fadeT)
    fadeT = setTimeout(() => {
      if (input.hidden) box.classList.remove('awake')
    }, 8000)
  }

  function line(name, text, cls) {
    const p = document.createElement('p')
    if (cls) p.className = cls
    if (name) {
      const b = document.createElement('b')
      b.textContent = name + '：'
      p.append(b)
    }
    p.append(document.createTextNode(text))
    log.appendChild(p)
    while (log.children.length > 6) log.firstElementChild.remove()
    wake()
  }

  addEventListener('rc:chat', (e) => {
    const d = e.detail || {}
    line(d.name || '旅人', d.text || '', d.me ? 'me' : '')
  })

  function open() {
    window.RC_TYPING = true
    sync()
    input.hidden = false
    input.value = ''
    box.classList.add('typing')
    wake()
    input.focus()
  }
  function close() {
    window.RC_TYPING = false
    input.hidden = true
    sync()
    input.blur()
    box.classList.remove('typing')
    wake()
  }

  input.addEventListener('keydown', (e) => {
    e.stopPropagation()
    if (e.key === 'Escape') {
      e.preventDefault()
      close()
    } else if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault()
      const t = input.value.trim()
      if (t) {
        const ok = window.RC_CHAT && window.RC_CHAT.say(t)
        if (!ok) line('', t, 'me')
        if (!window.RC_CHAT || !window.RC_CHAT.online()) line('', '（目前沒有其他玩家在線，只有你看得到）', 'sys')
      }
      close()
    }
  })
  input.addEventListener('blur', () => { if (!input.hidden) close() })
  input.addEventListener('keyup', (e) => e.stopPropagation())

  addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Enter' || e.repeat || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return
      if (!input.hidden || e.defaultPrevented || blocked(e.code)) return
      const t = e.target
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
      if (document.querySelector('dialog[open], #load:not(.out), body.ccm')) return
      e.preventDefault()
      e.stopImmediatePropagation()
      open()
    },
    true,
  )
  box.addEventListener('pointerenter', wake)
  return { line }
}
