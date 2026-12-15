import { actions, input, keyName, valid } from './input.mjs'

export function settingsUI({ account, quality, setQuality, refresh, clearDrag }) {
  const sheet = document.createElement('link')
  sheet.rel = 'stylesheet'
  sheet.href = new URL('./settings.css', import.meta.url).href
  document.head.append(sheet)
  const dialog = document.createElement('dialog')
  dialog.id = 'rcSettings'
  dialog.setAttribute('aria-labelledby', 'rcHeading')
  dialog.innerHTML = `
 <header><div><small>登界　／　REALMCLIMB</small><h2 id="rcHeading">遊戲選單</h2></div><button id="rcBack">關閉</button></header>
 <section id="rcHome">
 <button id="rcResume" class="primary">繼續遊戲</button>
 <button id="linkGoogle" hidden>綁定 Google（保留目前角色）</button>
 <small id="accountMenu" role="status"></small>
 <button id="rcKeys">按鍵設定 <span>›</span></button>
 <div class="rcRow">畫質<div><button data-quality="low">低</button><button data-quality="mid">中</button><button data-quality="high">高</button></div></div>
 <label class="rcRow">音樂音量<input type="range" id="rcVolume" min="0" max="100"><output></output></label>
 <div class="rcRow"><button id="rcMusic"></button><button id="rcSound"></button></div>
 <button id="rcHelp">操作說明 <span>›</span></button>
 <p>選單開啟時，遊戲世界仍會繼續運作。</p></section>
 <section id="rcBindings" hidden>
 <p>點選鍵位，再按鍵盤或滑鼠。兩組技能共用相同格位。</p>
 <div class="rcGrid"><b>動作</b><b>主鍵</b><b>副鍵</b></div>
 <div id="rcList"></div>
 <div class="rcRow"><button id="rcDefaults">恢復預設</button><button id="rcDone" class="primary">完成</button></div></section>
 <section id="rcGuide" hidden></section>
 <div id="rcCapture" hidden><article><strong></strong><p></p><div class="rcRow"><button id="rcCancel">取消</button><button id="rcClear">清除鍵位</button><button id="rcSwap" class="primary">交換</button></div></article></div>
 <div id="rcNotice" role="status"></div>`
  document.body.append(dialog)
  account?.mount(dialog)
  const $ = (id) => dialog.querySelector('#rc' + id)
  const launcher = document.createElement('button')
  launcher.id = 'rcLauncher'
  launcher.textContent = '☰'
  launcher.title = '遊戲選單'
  launcher.setAttribute('aria-label', '遊戲選單')
  document.body.append(launcher)
  const music = document.getElementById('bgmA'),
    toggle = document.getElementById('bMus'),
    sound = document.getElementById('bSfx')
  let volume = 45
  try {
    const value = localStorage.getItem('rc_music_volume')
    if (value !== null && +value >= 0 && +value <= 100) volume = +value
  } catch {}
  function audio() {
    if (music.volume !== volume / 100) music.volume = volume / 100
    $('Volume').value = volume
    dialog.querySelector('output').value = volume + '%'
    $('Music').textContent = '音樂　' + (toggle.classList.contains('off') ? '關' : '開')
    $('Sound').textContent = '音效　' + (sound.classList.contains('on') ? '開' : '關')
  }
  music.addEventListener('volumechange', audio)
  $('Volume').oninput = (e) => {
    volume = +e.target.value
    try {
      localStorage.setItem('rc_music_volume', volume)
    } catch {}
    audio()
  }
  $('Music').onclick = () => {
    toggle.click()
    audio()
  }
  $('Sound').onclick = () => {
    sound.click()
    audio()
  }
  function paintQuality() {
    for (const b of dialog.querySelectorAll('[data-quality]')) {
      b.setAttribute('aria-pressed', b.dataset.quality === quality())
      b.onclick = () => {
        setQuality(b.dataset.quality)
        paintQuality()
      }
    }
  }
  let page = 'Home',
    waiting = null
  const cells = []
  for (const [id, name] of actions) {
    const row = document.createElement('div')
    row.className = 'rcGrid'
    const title = document.createElement('span')
    title.textContent = name
    row.append(title)
    for (const slot of [0, 1]) {
      const b = document.createElement('button')
      b.dataset.action = id
      b.dataset.slot = slot
      b.setAttribute('aria-label', name + (slot ? '副鍵' : '主鍵'))
      b.onclick = () => {
        waiting = { id, slot }
        $('Capture').hidden = false
        $('Capture').querySelector('strong').textContent = b.getAttribute('aria-label')
        $('Capture').querySelector('p').textContent = '按下新鍵，或在此點擊滑鼠左、中、右鍵。'
        $('Swap').hidden = true
        $('Clear').hidden = false
        $('Cancel').focus()
      }
      row.append(b)
      cells.push(b)
    }
    $('List').append(row)
  }
  function labels() {
    for (const b of cells) b.textContent = keyName(input.code(b.dataset.action, +b.dataset.slot))
    const k = input.label
    $('Guide').textContent = [
      k('forward') +
        ' ' +
        k('left') +
        ' ' +
        k('back') +
        ' ' +
        k('right') +
        '　移動　　' +
        k('sprint') +
        '　衝刺',
      k('jump') + '　跳躍　　' + k('dodge') + '　翻滾／閃避',
      k('attack') + '　點按普攻，按住蓄力，放開劈斬',
      k('heavy') + '　直接重擊或接續連招　　' + k('guard') + '　按住格擋',
      k('lock') + '　鎖定或解除　　' + k('nextTarget') + '　下一個目標',
      k('skillPage') + '　切換技能組，技能格依序為',
      actions
        .slice(-8)
        .map(([id]) => k(id))
        .join('　'),
      k('interact') + '　互動／攀繩　　' + k('map') + '　地圖　　' + k('journal') + '　日誌',
      '拖曳畫面轉鏡頭，滾輪調整距離。',
    ].join('\n')
    launcher.title = '遊戲選單　' + k('menu')
    refresh()
  }
  function cancel() {
    waiting = null
    $('Capture').hidden = true
  }
  function done(result) {
    cancel()
    $('Notice').textContent = result.saved ? '已儲存按鍵設定' : '儲存空間不可用，本次遊戲仍有效。'
  }
  function choose(code) {
    const { id, slot } = waiting
    const result = input.bind(id, slot, code)
    if (!result.conflict) {
      done(result)
      return
    }
    const other = actions.find((a) => a[0] === result.conflict.id)
    const previous = input.code(id, slot)
    $('Capture').querySelector('p').textContent =
      keyName(code) +
      ' 已用於「' +
      other[1] +
      '」，交換後該鍵位將改為' +
      (previous ? keyName(previous) : '未設定') +
      '。'
    waiting.conflict = true
    $('Swap').hidden = false
    $('Clear').hidden = true
    $('Swap').onclick = () => done(input.bind(id, slot, code, true))
  }
  $('Clear').onclick = () => choose(null)
  $('Cancel').onclick = cancel
  $('Defaults').onclick = () => done(input.restore())
  function show(name) {
    page = name
    cancel()
    for (const key of ['Home', 'Bindings', 'Guide']) $(key).hidden = key !== page
    $('Heading').textContent = { Home: '遊戲選單', Bindings: '按鍵設定', Guide: '操作說明' }[page]
    $('Back').textContent = page === 'Home' ? '關閉' : '返回'
    $('Notice').textContent = ''
    if (!dialog.open) {
      input.reset()
      clearDrag()
      audio()
      paintQuality()
      dialog.showModal()
    }
  }
  function back() {
    if (waiting) cancel()
    else if (page === 'Home') dialog.close()
    else show('Home')
  }
  dialog.oncancel = (e) => {
    e.preventDefault()
    back()
  }
  dialog.oncontextmenu = (e) => e.preventDefault()
  $('Keys').onclick = () => show('Bindings')
  $('Help').onclick = () => show('Guide')
  $('Back').onclick = back
  $('Resume').onclick = () => dialog.close()
  $('Done').onclick = () => show('Home')
  launcher.onclick = () => show('Home')
  input.onPress('menu', launcher.onclick)
  input.onChange(labels)
  labels()
  audio()
  return {
    get open() {
      return dialog.open
    },
    capture(code, repeat) {
      if (
        code === 'Escape' ||
        (!waiting && input.action(code) === 'menu' && !document.activeElement.matches('input'))
      ) {
        if (!repeat) back()
        return true
      }
      if (!waiting) return false
      if (!repeat && !waiting.conflict && valid(code)) choose(code)
      return true
    },
    captureMouse(code, target) {
      if (!waiting || waiting.conflict || target.closest('button')) return false
      choose(code)
      return true
    },
  }
}
