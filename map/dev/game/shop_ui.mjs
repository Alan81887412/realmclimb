// 12-15 試玩版：背包（I）、金幣、裝備欄、拾取提示、商店／收購／鍛造（整備、獸飾）面板。
// 規則都在 inventory.mjs（照本體 arsenal.js、game.js）；這裡只畫介面。版面寫法參考本體 ui.js 的 renderShop 與武器架。
// 風格照地圖現有面板（任務對話 quest_ui.css）：深色、黃銅邊、Noto Sans TC。
import { ITEMS } from '../../../js/core.js'
import { TIERS, TIER_MAX, CHARMS, CHARM_IDS, CHARM_FEE, CHARM_TIER, CLOAKS } from '../../../js/data06.js'
import { SHOPS, sellable, npcText } from './inventory.mjs'

// NPC 職能（照 rebuild/design：布洛克＝鐵匠鋪、瑟琳＝藥草屋、卡斯帕＝費瑞商會）
export const ROLES = {
  brock: { kind: 'forge', title: '布洛克・鐵匠鋪' },
  selene: { kind: 'shop', title: '瑟琳・藥草屋' },
  caspar: { kind: 'sell', title: '卡斯帕・費瑞商會收購' },
}

const CSS = `
.rcb{--brass:#cda865;--gold:#ffda8c;--muted:#aec3ce;color:#f7f4ea;font:14px/1.55 'Noto Sans TC',system-ui,sans-serif}
.rcb *{box-sizing:border-box}
.rcb button{font:inherit;color:inherit;cursor:pointer;border:1px solid #cda86575;background:#ffe1a20d;padding:4px 12px;border-radius:6px;min-height:32px}
.rcb button:hover:not(:disabled){border-color:var(--gold);background:#36404a}
.rcb button:disabled{opacity:.45;cursor:default}
.rcb button.go{background:#eac681;color:#152331;font-weight:700}
.rcb button.go:hover:not(:disabled){background:#ffdf9e}
#rcGold{position:fixed;left:14px;top:14px;z-index:6;display:flex;align-items:center;gap:8px;padding:5px 10px 5px 8px;border-radius:8px;background:linear-gradient(112deg,rgba(24,42,54,.92),rgba(11,24,36,.88));border:1px solid var(--brass);font-variant-numeric:tabular-nums;cursor:pointer;user-select:none}
#rcGold i{display:inline-block;width:16px;height:16px;border-radius:50%;background:radial-gradient(circle at 35% 35%,#fff3c0,#e8b64a 55%,#a8761c);box-shadow:0 0 6px #ffc85a88}
#rcGold b{color:var(--gold);min-width:2.5em}
#rcGold small{color:var(--muted);font-size:12px;border-left:1px solid #cda86555;padding-left:8px}
#rcFeed{position:fixed;left:14px;top:58px;z-index:6;display:flex;flex-direction:column;gap:4px;pointer-events:none;max-width:min(360px,40vw)}
#rcFeed div{padding:4px 10px;border-radius:6px;background:rgba(11,24,36,.86);border-left:3px solid var(--brass);color:var(--gold);font-size:13px;transition:opacity .5s,transform .5s}
#rcFeed div.warn{color:#ffb39a;border-left-color:#d9734f}
#rcFeed div.off{opacity:0;transform:translateX(-12px)}
#rcPanel{position:fixed;left:50%;top:64px;transform:translateX(-50%);z-index:41;width:min(640px,calc(100vw - 600px));min-width:min(520px,94vw);max-height:calc(100vh - 230px);display:flex;flex-direction:column;background:linear-gradient(112deg,rgba(24,42,54,.97),rgba(11,24,36,.95));border:1px solid var(--brass);border-radius:9px;box-shadow:0 6px 24px #03122066}
#rcPanel[hidden]{display:none}
#rcPanel header{display:flex;align-items:center;gap:10px;padding:10px 16px 8px;border-bottom:1px solid #cda86555;font-size:17px}
#rcPanel header strong{color:var(--gold);letter-spacing:.04em}
#rcPanel header .g{margin-left:auto;color:var(--gold);font-size:14px;font-variant-numeric:tabular-nums}
#rcPanel header .g i{display:inline-block;width:12px;height:12px;border-radius:50%;margin-right:5px;vertical-align:-1px;background:radial-gradient(circle at 35% 35%,#fff3c0,#e8b64a 55%,#a8761c)}
#rcPanel header button{min-height:28px;padding:0 10px}
#rcPanel .say{padding:8px 16px 0;color:#e8dfc8;font-size:14px}
#rcPanel nav{display:flex;gap:6px;padding:8px 16px 0}
#rcPanel nav button.on{border-color:var(--gold);background:#cda86533;color:var(--gold)}
#rcPanel .body{overflow:auto;padding:10px 16px 14px;overscroll-behavior:contain}
#rcPanel .row{display:grid;grid-template-columns:38px 1fr auto;gap:10px;align-items:center;padding:8px 0;border-top:1px solid #ffffff14}
#rcPanel .row:first-child{border-top:0}
#rcPanel .row .bt{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
#rcPanel .row small,#rcPanel .note{color:var(--muted);font-size:12.5px;display:block}
#rcPanel .note{margin-top:8px}
#rcPanel .gl{width:38px;height:38px;border-radius:7px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:17px;color:#1a1a14;border:1px solid #0006;box-shadow:inset 0 0 0 1px #fff3}
#rcPanel .bag{display:grid;grid-template-columns:200px 1fr;gap:14px}
#rcPanel .eq{display:flex;flex-direction:column;gap:8px}
#rcPanel .slot{border:1px solid #cda86555;border-radius:8px;padding:8px 10px;background:#0b182466}
#rcPanel .slot h4{margin:0 0 2px;font-size:12px;color:var(--muted);font-weight:400}
#rcPanel .slot b{color:var(--gold)}
#rcPanel .slot small{display:block;color:var(--muted);font-size:12px}
#rcPanel .sum{font-size:12px;color:var(--muted);line-height:1.7}
#rcPanel .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(52px,1fr));gap:6px;align-content:start}
#rcPanel .cell{position:relative;height:52px;padding:0;border-radius:7px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:18px;color:#1a1a14}
#rcPanel .cell u{position:absolute;right:3px;bottom:1px;text-decoration:none;font:700 11px system-ui;color:#fff;text-shadow:0 0 3px #000,0 0 2px #000}
#rcPanel .cell.sel{outline:2px solid var(--gold);outline-offset:1px}
#rcPanel .empty{color:var(--muted);font-size:13px;padding:10px 0}#rcPanel .grid>.empty{grid-column:1/-1}
#rcPanel .det{margin-top:10px;border-top:1px solid #cda86555;padding-top:8px;min-height:64px}
#rcPanel .det b{color:var(--gold)}
#rcPanel .det p{margin:2px 0 6px;color:#e8dfc8;font-size:13px}
#rcPanel .mats{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:12.5px}
#rcPanel .mats .ok{color:#a8e0a0}#rcPanel .mats .no{color:#ff9f8a}
#rcPanel .tier{display:flex;gap:4px;margin:4px 0 8px}
#rcPanel .tier span{flex:1;text-align:center;font-size:12px;padding:3px 0;border-radius:4px;background:#ffffff0d;color:var(--muted)}
#rcPanel .tier span.on{background:#cda86544;color:var(--gold)}
#rcPanel .why{color:#ff9f8a;font-size:12.5px}
#rcPanel .row.off{opacity:.45}
#rcCast{position:fixed;left:50%;bottom:150px;transform:translateX(-50%);z-index:7;width:min(300px,70vw);padding:6px 12px 8px;border-radius:8px;background:linear-gradient(112deg,rgba(24,42,54,.92),rgba(11,24,36,.88));border:1px solid var(--brass);text-align:center;pointer-events:none}
#rcCast[hidden]{display:none}
#rcCast span{display:block;font-size:13px;color:var(--gold);margin-bottom:4px}
#rcCast i{display:block;height:6px;border-radius:3px;background:#ffffff1a;overflow:hidden}
#rcCast b{display:block;height:100%;width:0;background:var(--gold)}
@media (max-width:1100px){#rcPanel{width:min(640px,94vw)}}
@media (max-width:700px),(max-height:500px){#rcPanel{top:8px;max-height:calc(100vh - 16px)}#rcPanel .bag{grid-template-columns:1fr}#rcFeed{top:52px}}
`

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const glyph = (id) => {
  const it = ITEMS[id] || {}
  return `<span class="gl" style="background:${it.color || '#999'}">${esc(it.glyph || '？')}</span>`
}
const desc = (id) => esc(npcText((ITEMS[id] && ITEMS[id].desc) || ''))
const tierName = (t) => (t > 0 ? `${'一二三四五'[t - 1]}階「${TIERS[t].name}」` : '基礎款')

// tp（傳送卷軸，可省略）：list()＝[{id,name,on}]、why()＝現在不能用的原因（'' 可用）、start(id)＝關面板後開始施放
// opts：inv（createInventory）、onModal(open)、bagKey()＝背包鍵名、healKey()、hp01()＝目前生命比例、talkLine(id)＝NPC 一句話
export function mountShopUI({ inv, root = document.body, onModal = () => {}, bagKey = () => 'I', healKey = () => 'Q', hp01 = () => 0, talkLine = () => '', isBagKey = (c) => c === 'KeyI', tp = null }) {
  const st = document.createElement('style')
  st.textContent = CSS
  document.head.appendChild(st)
  const wrap = document.createElement('div')
  wrap.className = 'rcb'
  wrap.innerHTML = `<div id="rcGold" title="背包"><i></i><b>0</b><small>背包 ${esc(bagKey())}</small></div><div id="rcFeed"></div><section id="rcPanel" hidden role="dialog" aria-modal="true"></section><div id="rcCast" hidden><span></span><i><b></b></i></div>`
  root.appendChild(wrap)
  const goldEl = wrap.querySelector('#rcGold'),
    goldB = goldEl.querySelector('b'),
    goldK = goldEl.querySelector('small'),
    feed = wrap.querySelector('#rcFeed'),
    panel = wrap.querySelector('#rcPanel'),
    castEl = wrap.querySelector('#rcCast')
  let mode = '',
    npc = '',
    tab = 'tier',
    sel = '',
    line = ''

  function feedLine(text, kind) {
    if (!text) return
    const d = document.createElement('div')
    d.textContent = text
    if (kind === 'warn') d.className = 'warn'
    feed.appendChild(d)
    while (feed.children.length > 5) feed.firstChild.remove()
    setTimeout(() => d.classList.add('off'), 4200)
    setTimeout(() => d.remove(), 4800)
  }
  function hud() {
    goldB.textContent = inv.P.gold
    goldK.textContent = '背包 ' + bagKey()
  }

  function head(title) {
    return `<header><strong>${esc(title)}</strong><span class="g"><i></i>${inv.P.gold} 金幣</span><button data-a="close" title="關閉（Esc）">✕</button></header>`
  }

  function renderBag() {
    const w = inv.weapon(),
      P = inv.P,
      G = inv.gear
    const charm = w.c ? `${esc(ITEMS[w.c].name)}<small>${esc(CHARMS[w.c].text)}</small>` : `<small>${w.t >= CHARM_TIER ? '空著（找布洛克裝上）' : '二階「鑲牙」起才有獸飾格'}</small>`
    const ck = P.cloak ? `<b>${esc(ITEMS[P.cloak].name)}</b><small>受到的傷害 −${Math.round(CLOAKS[P.cloak].dr * 100)}%</small>` : '<small>沒有穿</small>'
    const ids = Object.keys(P.inv).filter((id) => ITEMS[id] && P.inv[id] > 0)
    if (sel && !ids.includes(sel)) sel = ''
    const cells = ids.map((id) => `<button class="cell${id === sel ? ' sel' : ''}" data-sel="${id}" style="background:${ITEMS[id].color}" title="${esc(ITEMS[id].name)}">${esc(ITEMS[id].glyph || '？')}<u>${P.inv[id]}</u></button>`).join('')
    let det = '<p class="empty">點一格看說明。</p>'
    if (sel) {
      const it = ITEMS[sel],
        acts = []
      if (it.heal || it.regen) {
        const left = inv.potLeft()
        acts.push(`<button class="go" data-a="use" data-id="${sel}" ${left > 0 ? 'disabled' : ''}>${left > 0 ? '冷卻中 ' + Math.ceil(left) + ' 秒' : '使用'}</button>`)
      }
      if (it.tp && tp) acts.push(`<button class="go" data-a="tpPick">使用（選地點）</button>`)
      if (it.kind === 'cloak') acts.push(`<button class="go" data-a="use" data-id="${sel}">${P.cloak === sel ? '收起來' : '穿上'}</button>`)
      det = `<b>${esc(it.name)}</b>　×${P.inv[sel]}${it.sell ? `<small>商會收購價 ${it.sell} 金</small>` : ''}<p>${desc(sel)}</p>${acts.join(' ')}`
    }
    panel.innerHTML =
      head('背包') +
      `<div class="body"><div class="bag"><div class="eq">` +
      `<div class="slot"><h4>武器</h4><b>${esc(w.name)}</b>　${tierName(w.t)}<small>傷害 +${Math.round(w.dmg * 100)}%</small></div>` +
      `<div class="slot"><h4>獸飾</h4>${charm}</div>` +
      `<div class="slot"><h4>披肩</h4>${ck}</div>` +
      `<div class="sum">造成的傷害 ×${G.dmg.toFixed(2)}<br>重擊 ×${G.heavy.toFixed(2)}　暴擊 +${Math.round(G.crit * 100)}%<br>耗體力 ×${G.act.toFixed(2)}　減傷 ${Math.round(G.dr * 100)}%</div>` +
      `</div><div><div class="grid">${cells || '<p class="empty">背包是空的。擊敗野獸會直接得到毛皮、獠牙與獸肉。</p>'}</div><div class="det">${det}</div></div></div>` +
      `<p class="note">${esc(healKey())} 鍵：使用回復道具（戰鬥中先喝藥水）。素材賣給費瑞商會的卡斯帕；武器整備找鐵匠鋪的布洛克；治療藥水在藥草屋的瑟琳。</p></div>`
  }

  function renderShop() {
    const rows = (SHOPS[npc] || [])
      .map((id) => {
        const it = ITEMS[id],
          own = inv.count(id),
          full = inv.room(id) < 1,
          poor = inv.P.gold < it.buy
        return `<div class="row">${glyph(id)}<div><b>${esc(it.name)}</b>${own ? `　×${own}` : ''}<small>${desc(id)}</small></div><div class="bt"><button class="go" data-a="buy" data-id="${id}" ${full || poor ? 'disabled' : ''} title="${poor ? '金幣不夠' : ''}">${full ? '帶不下了' : `購買　${it.buy} 金`}</button></div></div>`
      })
      .join('')
    panel.innerHTML = head(ROLES[npc].title) + (line ? `<p class="say">${esc(line)}</p>` : '') + `<div class="body">${rows}</div>`
  }

  // 傳送卷軸：已走到過的地點（沒去過的灰掉）
  function renderTp() {
    const L = tp ? tp.list() : [],
      why = tp ? tp.why() : '',
      n = inv.count('tpscroll')
    const rows = L.map(
      (w) =>
        `<div class="row${w.on ? '' : ' off'}">${glyph('tpscroll')}<div><b>${esc(w.on ? w.name : '？？？')}</b><small>${w.on ? '曾經到過' : '還沒去過'}</small></div><div class="bt"><button class="go" data-a="tpGo" data-id="${esc(w.id)}" ${w.on && !why && n > 0 ? '' : 'disabled'}>傳送</button></div></div>`
    ).join('')
    panel.innerHTML =
      head('傳送卷軸　×' + n) +
      `<div class="body">${why ? `<p class="why">${esc(why)}</p>` : ''}${rows}<p class="note">選一個地點後專心唸 1.5 秒：移動、翻滾或被打中會中斷，卷軸不會用掉。走到地圖上有名字的地點就會記下。</p><button data-a="back">回背包</button></div>`
  }

  function renderSell() {
    const ids = sellable(inv.P)
    const rows = ids
      .map((id) => {
        const it = ITEMS[id],
          n = inv.count(id)
        return `<div class="row">${glyph(id)}<div><b>${esc(it.name)}</b>　×${n}<small>${desc(id)}</small></div><div class="bt"><button data-a="sell" data-id="${id}">賣 1　+${it.sell}</button><button class="go" data-a="sellAll" data-id="${id}">全賣　+${it.sell * n}</button></div></div>`
      })
      .join('')
    panel.innerHTML =
      head(ROLES[npc].title) +
      (line ? `<p class="say">${esc(line)}</p>` : '') +
      `<div class="body">${rows || '<p class="empty">背包裡沒有可以賣的素材。擊敗野獸會直接得到毛皮、獠牙與獸肉。</p>'}<p class="note">商會只收野獸的素材；藥水、獸飾、戰利品不收。</p></div>`
  }

  function matsHtml(rows) {
    return `<div class="mats">${rows.map(([, name, need, have]) => `<span class="${have >= need ? 'ok' : 'no'}">${esc(name)} ${have}/${need}</span>`).join('')}</div>`
  }
  function renderForge() {
    const w = inv.weapon()
    let body = ''
    if (tab === 'tier') {
      const I = inv.upgradeInfo()
      const bar = Array.from({ length: TIER_MAX }, (_, i) => `<span class="${i < w.t ? 'on' : ''}">${TIERS[i + 1].name}</span>`).join('')
      body = `<div class="row"><span class="gl" style="background:#c9ccd2">劍</span><div><b>${esc(w.name)}</b>　${tierName(w.t)}<small>目前傷害 +${Math.round(w.dmg * 100)}%</small></div><div></div></div><div class="tier">${bar}</div>`
      if (I.max) body += '<p class="empty">已經整備到最高階了。</p>'
      else if (w.t >= inv.DEMO_TIER) body += '<p class="empty">試玩版只開放到一階，二階以上在正式版開放。</p>'
      else {
        const show = I.show.length ? `<div class="mats">要出示（不消耗）：${I.show.map(([, n, ok]) => `<span class="${ok ? 'ok' : 'no'}">${esc(n)}</span>`).join('')}</div>` : ''
        body += `<div class="det"><b>下一階：${tierName(I.tier)}</b>　傷害 +${Math.round(I.dmg * 100)}%${I.slot ? '，開獸飾格' : ''}<p>工錢 ${I.fee} 金${I.half ? '（這一階做過，素材減半）' : ''}</p>${matsHtml(I.mats)}${show}<p>${I.why ? `<span class="why">${esc(I.why)}</span>` : ''}</p><button class="go" data-a="upgrade" ${I.why ? 'disabled' : ''}>整備（${I.fee} 金）</button></div>`
      }
      body += '<p class="note">整備必定成功；同一階做過之後，素材減半（工錢照付）。</p>'
    } else {
      const slotOk = w.t >= CHARM_TIER
      body = `<p class="note" style="margin-top:0">獸飾：製作 ${CHARM_FEE.make} 金、裝上免費、拆下 ${CHARM_FEE.move} 金。武器二階「鑲牙」起才有獸飾格。目前：${w.c ? esc(ITEMS[w.c].name) + `　<button data-a="unset">拆下（${CHARM_FEE.move} 金）</button>` : slotOk ? '空著' : '還沒有獸飾格'}</p>`
      body += CHARM_IDS.map((id) => {
        const K = CHARMS[id],
          why = inv.charmCheck(id),
          setWhy = inv.setCharmCheck(id),
          have = inv.count(id)
        return `<div class="row">${glyph(id)}<div><b>${esc(ITEMS[id].name)}</b>${have ? `　×${have}` : ''}<small>${esc(K.text)}</small>${matsHtml(inv.matRows(K.mats))}</div><div class="bt"><button data-a="make" data-id="${id}" ${why ? 'disabled' : ''} title="${esc(why)}">製作　${CHARM_FEE.make} 金</button><button class="go" data-a="set" data-id="${id}" ${setWhy ? 'disabled' : ''} title="${esc(setWhy)}">裝上</button></div></div>`
      }).join('')
    }
    panel.innerHTML =
      head(ROLES.brock.title) +
      (line ? `<p class="say">${esc(line)}</p>` : '') +
      `<nav><button data-tab="tier" class="${tab === 'tier' ? 'on' : ''}">整備武器</button><button data-tab="charm" class="${tab === 'charm' ? 'on' : ''}">獸飾</button></nav><div class="body">${body}<p class="note">試玩版：第一幕只開放一階整備；二階「鑲牙」（需要鐵礦）與獸飾格在正式版開放。</p></div>`
  }

  function render() {
    hud()
    if (panel.hidden) return
    const sc = panel.querySelector('.body'),
      top = sc ? sc.scrollTop : 0
    if (mode === 'bag') renderBag()
    else if (mode === 'shop') renderShop()
    else if (mode === 'sell') renderSell()
    else if (mode === 'forge') renderForge()
    else if (mode === 'tp') renderTp()
    const b2 = panel.querySelector('.body')
    if (b2) b2.scrollTop = top
  }

  let openEv = null // 開面板的那一個按鍵事件（同一事件不再拿來關）
  function open(m, id) {
    const was = !panel.hidden
    openEv = window.event || null
    mode = m
    npc = id || ''
    line = id ? talkLine(id) || '' : ''
    if (m === 'forge') tab = 'tier'
    panel.hidden = false
    render()
    if (!was) onModal(true)
  }
  function close(later) {
    if (panel.hidden) return
    panel.hidden = true
    mode = ''
    // 用按鍵關的：等這個按鍵事件跑完才放開遊戲輸入（免得同一下 Esc 又打開遊戲選單）
    if (later) setTimeout(() => panel.hidden && onModal(false), 0)
    else onModal(false)
  }
  function toggleBag() {
    if (!panel.hidden && (mode === 'bag' || mode === 'tp')) return close()
    if (panel.hidden && window.RC_MODAL) return // 其他對話開著時不疊開
    open('bag')
  }
  // NPC 職能：有就開面板，回傳 true
  function talk(id) {
    const R = ROLES[id]
    if (!R) return false
    open(R.kind, id)
    return true
  }

  panel.addEventListener('click', (e) => {
    const b = e.target.closest('button')
    if (!b || b.disabled) return
    const a = b.dataset.a,
      id = b.dataset.id
    if (b.dataset.tab) {
      tab = b.dataset.tab
      return render()
    }
    if (b.dataset.sel) {
      sel = b.dataset.sel === sel ? '' : b.dataset.sel
      return render()
    }
    if (a === 'close') return close()
    if (a === 'tpPick' || a === 'back') {
      mode = a === 'back' ? 'bag' : 'tp'
      return render()
    }
    if (a === 'tpGo') {
      if (!tp || tp.why()) return render()
      close()
      tp.start(id)
      return
    }
    if (a === 'use') inv.use(id, hp01())
    else if (a === 'buy') inv.buy(id)
    else if (a === 'sell') inv.sell(id, false)
    else if (a === 'sellAll') inv.sell(id, true)
    else if (a === 'upgrade') inv.upgrade()
    else if (a === 'make') inv.makeCharm(id)
    else if (a === 'set') inv.setCharm(id)
    else if (a === 'unset') inv.removeCharm()
    render()
  })
  goldEl.addEventListener('click', toggleBag)
  // Esc 關面板（攔在最前面，不讓遊戲選單同時打開）
  function keydown(e) {
    if (panel.hidden || e === openEv) return
    if (e.code === 'Escape' || ((mode === 'bag' || mode === 'tp') && isBagKey(e.code))) {
      e.preventDefault()
      e.stopImmediatePropagation()
      close(true)
    }
  }
  window.addEventListener('keydown', keydown, true)
  // 冷卻倒數：面板開著且選到回復道具時每秒更新一次
  // 面板開著時，別的程式（例如創角轉場結束）把 RC_MODAL 清掉了，就再設回去，免得遊戲按鍵穿過面板
  let cdN = 0,
    cdWas = false
  const cdT = setInterval(() => {
    if (panel.hidden) return
    if (!window.RC_MODAL) onModal(true)
    if (++cdN % 4) return
    // 冷卻倒數：每秒重畫；倒數到零那一次也要重畫（按鈕恢復可用）
    const cd = inv.potLeft() > 0
    if (mode === 'bag' && sel && (cd || cdWas)) render()
    cdWas = cd
  }, 250)
  const off = inv.on((t, m) => {
    if (t === 'msg') feedLine(m.text, m.kind === 'toast' ? 'warn' : '')
    else render()
  })
  hud()
  return {
    open,
    close,
    toggleBag,
    talk,
    feed: feedLine,
    // 施放進度條：frac＝0–1；null＝收起
    castBar(text, frac) {
      if (frac == null) {
        castEl.hidden = true
        return
      }
      castEl.hidden = false
      castEl.firstChild.textContent = text
      castEl.querySelector('b').style.width = Math.round(Math.max(0, Math.min(1, frac)) * 100) + '%'
    },
    render,
    isOpen: () => !panel.hidden,
    mode: () => (panel.hidden ? '' : mode),
    el: panel,
    dispose() {
      off()
      clearInterval(cdT)
      window.removeEventListener('keydown', keydown, true)
      wrap.remove()
      st.remove()
    },
  }
}
