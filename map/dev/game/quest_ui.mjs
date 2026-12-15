// UI 只讀任務狀態，遊戲自行提供位置、按鍵設定與暫停策略。
export function mountQuestUI(
  q,
  { root = document.body, journalCode = () => 'KeyQ', journalKey = null, listen = true, onModal = () => {} } = {},
) {
  const make = (tag, cls, text) => {
    const node = document.createElement(tag)
    node.className = cls
    if (text != null) node.textContent = text
    return node
  }
  const button = (label, fn, cls = '') => {
    const b = make('button', cls, label)
    b.type = 'button'
    b.onclick = fn
    return b
  }
  const host = make('section', 'rcq')
  const tracker = button('', toggleJournal, 'rcq-track')
  const heading = make('strong', ''),
    task = make('span', ''),
    distance = make('small', '')
  tracker.append(heading, task, distance)
  const toast = make('div', 'rcq-toast')
  toast.hidden = true
  toast.setAttribute('role', 'status')
  const modal = make('dialog', 'rcq-modal')
  const box = make('article', '')
  modal.append(box)
  host.append(tracker, toast, modal)
  root.append(host)
  let journal = false,
    active = null,
    line = 0,
    x,
    y,
    timer,
    marker,
    focusBefore
  const code = () => (typeof journalCode === 'function' ? journalCode() : journalCode)
  function notify(text) {
    toast.textContent = text
    toast.hidden = false
    clearTimeout(timer)
    timer = setTimeout(() => (toast.hidden = true), 3600)
  }
  function update(X, Y, TX, TY) {
    x = X
    y = Y
    // 12-15：巡走的 NPC 會離開任務資料的座標，遊戲可傳入目前實際位置 TX、TY
    const mx = marker && Number.isFinite(TX) ? TX : marker?.x,
      my = marker && Number.isFinite(TY) ? TY : marker?.y
    const label =
      marker && Number.isFinite(X) && Number.isFinite(Y)
        ? marker.name + ' · ' + Math.round(Math.hypot(X - mx, Y - my)) + ' m'
        : ''
    if (distance.textContent !== label) distance.textContent = label
  }
  function toggleJournal() {
    if (active) return false
    journal = !journal
    render()
    return true
  }
  function close() {
    if (active) return q.cancel()
    if (journal) return toggleJournal()
    return false
  }
  // 12-16 製作人：對話不能回上一句、點太快會跳過中間句 → 逐字顯示（打字中點一下先顯示完整句）、
  // 新句出現 0.35 秒內不接受「下一句」（防連點），並加「上一句」（按鈕、← 或 Backspace）。
  let typed = null // { key, shown, full, timer, at }
  function typing() {
    return typed && typed.shown < typed.full.length
  }
  function finishTyping() {
    if (!typing()) return false
    clearInterval(typed.timer)
    typed.shown = typed.full.length
    if (typed.el) typed.el.textContent = typed.full
    return true
  }
  function prev() {
    if (!active || line === 0) return false
    finishTyping()
    line--
    typed = null
    renderModal()
    return true
  }
  function next() {
    if (!active) return false
    if (finishTyping()) return true
    if (typed && performance.now() - typed.at < 350) return true
    if (line + 1 < active.lines.length) {
      line++
      renderModal()
      return true
    }
    if (active.choices.length) return false
    return q.confirm()
  }
  function renderModal() {
    const open = !!active || journal
    tracker.hidden = open
    if (!open) {
      if (modal.open) {
        modal.close()
        onModal(false)
        focusBefore?.focus({ preventScroll: true })
      }
      return
    }
    const v = q.view(),
      title = active ? active.speaker : '任務日誌'
    modal.classList.toggle('rcq-book', journal)
    modal.setAttribute('aria-label', title)
    const top = make('header', '')
    top.append(make('strong', '', title))
    if (!active?.required) top.append(button(journal ? '關閉' : '稍後', close))
    box.replaceChildren(top)
    const actions = make('footer', '')
    if (journal) {
      for (const [id, quest] of Object.entries(q.data.quests)) {
        const done = v.completed.includes(id),
          here = v.quest === id
        const row = make('section', here ? 'rcq-current' : '')
        row.append(
          make('strong', '', id + '　' + quest.title),
          make(
            'small',
            '',
            done ? '已完成 · ' + quest.xp + ' XP' : here ? (v.step ? '進行中' : '待接取') : '尚未開放',
          ),
        )
        if (here) {
          row.append(
            make('p', '', task.textContent),
            make(
              'small',
              '',
              // 12-15 QA：座標只在 ?dev 顯示，試玩版只寫地點名
              marker.name + (globalThis.RC_DEV ? '　(' + marker.x + ', ' + marker.y + ')' : '') + '　獎勵 ' + quest.xp + ' XP',
            ),
          )
        }
        box.append(row)
      }
    } else {
      box.append(make('small', '', v.title + '　' + (line + 1) + ' / ' + active.lines.length))
      const full = active.lines[line]
      const key = v.title + '|' + line + '|' + full
      const body = make('p', '', '')
      body.onclick = next
      box.append(body)
      if (!typed || typed.key !== key) {
        if (typed) clearInterval(typed.timer)
        typed = { key, shown: 0, full, at: performance.now(), el: body }
        typed.timer = setInterval(() => {
          if (!typed || typed.key !== key) return
          typed.shown = Math.min(full.length, typed.shown + 2)
          if (typed.el) typed.el.textContent = full.slice(0, typed.shown)
          if (typed.shown >= full.length) clearInterval(typed.timer)
        }, 45)
      }
      typed.el = body
      body.textContent = full.slice(0, typed.shown)
      if (line > 0) actions.append(button('‹　上一句', prev, 'rcq-back'))
      const last = line === active.lines.length - 1
      if (last && active.choices.length) {
        active.choices.forEach((label, i) =>
          actions.append(button(i + 1 + '　' + label, () => q.confirm(i), 'rcq-choice')),
        )
      } else {
        const end = active.accept
          ? '接受任務'
          : v.step === q.data.quests[v.quest].steps.length - 1
            ? '完成任務'
            : '確認'
        actions.append(button(last ? end : '下一句　›', next, 'rcq-go'))
      }
      box.append(actions)
    }
    if (!modal.open) {
      focusBefore = document.activeElement
      onModal(true)
      modal.showModal()
    }
    ;(actions.querySelector('.rcq-go,.rcq-choice') ?? actions.firstElementChild ?? top.lastElementChild).focus({ preventScroll: true })
  }
  function render() {
    const v = q.view()
    marker = v.marker
    if (active !== v.dialog) {
      active = v.dialog
      line = 0
    }
    if (active) journal = false
    heading.textContent = v.quest ? '主線 ' + v.quest + '　' + v.title : '第一幕　信落艾柏'
    task.textContent = v.quest
      ? (v.hint || v.objective) + (v.total > 1 ? '　' + v.count + '/' + v.total : '')
      : '已完成 · 查看任務日誌'
    tracker.title = '任務日誌 ' + (code() || '')
    update(x, y)
    renderModal()
  }
  function handleKey(e) {
    if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return false
    if (!modal.open && (e.target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName)))
      return false
    const key = e.code
    // 由共用輸入開日誌，模態期間則在此處收下關閉鍵。
    if (journalKey ? modal.open && journalKey(key) : key === code()) {
      if (!e.repeat) toggleJournal()
      return true
    }
    if (!modal.open) return false
    if (key === 'Tab') return false
    if (e.repeat) return true
    if (key === 'Escape') close()
    else if (active && (key === 'ArrowLeft' || key === 'Backspace')) prev()
    else if (active && key === 'ArrowRight') next()
    else if (key === 'Enter' || key === 'Space' || key === 'NumpadEnter') {
      if (modal.contains(document.activeElement) && document.activeElement.tagName === 'BUTTON')
        document.activeElement.click()
      else next()
    } else if (active && line === active.lines.length - 1 && /^Digit[1-9]$/.test(key)) {
      const index = Number(key.slice(-1)) - 1
      if (active.choices[index]) q.confirm(index)
    }
    return true
  }
  function keydown(e) {
    if (handleKey(e)) {
      e.preventDefault()
      e.stopImmediatePropagation()
    }
  }
  modal.oncancel = (e) => {
    e.preventDefault()
    close()
  }
  for (const type of ['pointerdown', 'mousedown', 'click', 'wheel'])
    host.addEventListener(type, (e) => e.stopPropagation())
  if (listen) window.addEventListener('keydown', keydown, true)
  const off = q.subscribe((e) => {
    if (e.type === 'change') render()
    if (e.type === 'accepted') notify('已接取　' + e.title)
    if (e.type === 'completed') notify('已完成　' + e.title + '　＋' + e.amount + ' XP')
    if (e.type === 'hint') notify(e.text)
    if (e.type === 'saveError') notify('任務進度無法儲存')
  })
  render()
  if (q.view().error) notify('任務紀錄讀取失敗，請檢查儲存空間')
  return {
    update,
    toggleJournal,
    handleKey,
    next,
    close,
    notify,
    get busy() {
      return modal.open
    },
    destroy() {
      off()
      clearTimeout(timer)
      if (modal.open) {
        modal.close()
        onModal(false)
      }
      window.removeEventListener('keydown', keydown, true)
      host.remove()
    },
  }
}
