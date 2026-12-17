// 12-15 試玩版：背包、金幣、裝備欄（武器階級、獸飾、披肩）、回復道具、買賣。
// 規則與數值一律照遊戲本體：物品 js/core.js ITEMS（含 data06.js 的 ITEMS06）、整備／獸飾／披肩 js/arsenal.js（直接呼叫）、
// 買賣 js/game.js buy／sell、喝藥 js/game.js useItem＋drinkDone（POTION／MEAT）、倒下掉金幣 js/game.js die（3%、5 分鐘內不重複、錢袋 15 分鐘）。
// 存在 localStorage rc_inv（雲端存檔會帶走所有 rc_ 鍵）。不碰 DOM，可在 node 測試。
import { ITEMS, POTION, MEAT, clamp } from '../../../js/core.js'
import * as Ars from '../../../js/arsenal.js'
import { ORIGINAL, SWORDS, swordStyle } from './sword_styles.mjs'
import { DR_CAP } from '../../../js/data06.js'

export const KEY = 'rc_inv'
export const WP = 0 // 主角的武器：本體 WEAPONS[0]（單手劍；新地圖沒有盾，顯示名用「單手劍」）
export const WP_NAME = '單手劍'
// 本體 NPC 名字 → 新地圖 NPC（本體的鐵匠布蘿娜＝布洛克、獵人哈根做披肩）
export const npcText = (t) => String(t || '').replace(/布蘿娜|哈根/g, '布洛克').replace(/重攻擊/g, '重擊').replace(/鍛造素材/g, '整備素材')
// 12-15 試玩版新道具：傳送卷軸（製作人 12-15 決定；本體沒有這個道具，只加在地圖試玩版，不改 js/core.js）。
// 瑟琳的藥草屋賣，30 金、可堆疊；在背包裡使用 → 選一個走到過的傳送點（dev/game/waypoints.mjs）→ 施放 1.5 秒後傳送、扣一張。商會不收（沒有 sell）。
if (!ITEMS.tpscroll) ITEMS.tpscroll = { name: '傳送卷軸', glyph: '傳', color: '#8fb3d9', desc: '點選大地圖亮區，施放 1.5 秒後傳送到附近的安全陸地。交戰中無法使用。移動、閃避、出招、受擊或進入交戰都會中斷傳送，不消耗卷軸。', buy: 30, tp: 1 }
// 12-16 晚 製作人：回血道具被怪打到會中斷 → 分成兩種（試玩版數值，地圖這邊定，不改 js/core.js）：
//   速效藥水 qpot：按下立刻回 25% 生命，不會被打斷，冷卻 10 秒（和治療藥水各算各的冷卻，可以接著喝）。
//   治療藥水 potion：喝 1 秒（被打中斷、藥不扣），喝完 10 秒內慢慢回 60% 生命（回復中挨打不中斷），冷卻 15 秒。
export const QUICK = { heal: 0.25, cd: 10 }
export const SLOW = { use: 1.0, heal: 0.6, dur: 10, cd: 15 }
if (!ITEMS.qpot) ITEMS.qpot = { name: '速效藥水', glyph: '劑', color: '#ff8a7a', heal: 0.25, desc: `立即回復生命上限的 ${Math.round(QUICK.heal * 100)}%，不會被打斷。冷卻 ${QUICK.cd} 秒，與治療藥水分開計算。`, buy: 20, sell: 6 }
if (ITEMS.potion) ITEMS.potion = Object.assign({}, ITEMS.potion, { desc: `喝藥需 ${SLOW.use} 秒，受擊或閃避會中斷，不消耗藥水。喝完後 ${SLOW.dur} 秒內回復生命上限的 ${Math.round(SLOW.heal * 100)}%。冷卻 ${SLOW.cd} 秒，與獸肉共用冷卻。` })
// 試玩版的獸肉回復生命，與治療藥水共用冷卻。背包和技能窗共用這份說明。
if (ITEMS.meat) ITEMS.meat = { ...ITEMS.meat, desc: `進食需 ${POTION.use} 秒，吃完後 ${MEAT.dur} 秒內回復生命上限的 ${Math.round(MEAT.heal * 100)}%。受擊會中斷回復。冷卻 ${MEAT.cd} 秒，與治療藥水共用冷卻。` }
// 商店：本體 data06.js SHOP.merchant 賣的東西裡，第一幕用得到的只有治療藥水（礦鎬、食譜沒有對應的採集與料理系統）；另加試玩版的傳送卷軸
export const SHOPS = { selene: ['qpot', 'potion', 'tpscroll'] }
// 本體 game.js room：有 max 的道具有攜帶上限
export const room = (P, id) => Math.max(0, ((ITEMS[id] && ITEMS[id].max) || 9999) - (P.inv[id] || 0))
// 本體 ui.js renderShop：可賣＝有 sell、背包裡有、不是商店賣的東西
export const sellable = (P) => Object.keys(P.inv).filter((id) => ITEMS[id] && ITEMS[id].sell && P.inv[id] > 0 && !ITEMS[id].buy)

const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d)

export function createInventory({ store = globalThis.localStorage, key = KEY, now = () => Date.now(), heal = null, inCombat = () => false, gear = null, onStyle = () => {}, sfx = () => {} } = {}) {
  const P = { gold: 0, inv: {}, wps: {}, td: 0, cloak: '', lastDeath: 0, bag: null, potCd: 0, qCd: 0 }
  const subs = new Set()
  const msgs = [] // 最近的訊息（toast／loot），介面拿去顯示
  const say = (kind, text, icons) => {
    msgs.push({ kind, text: npcText(text), icons: icons || null })
    if (msgs.length > 20) msgs.shift()
    for (const f of subs) f('msg', msgs[msgs.length - 1])
  }
  const changed = () => {
    applyGear()
    save()
    for (const f of subs) f('change')
  }
  const done = (ok) => {
    if (ok) changed()
    return ok
  }
  const take = (id, n = 1) => {
    P.inv[id] = (P.inv[id] || 0) - n
    if (P.inv[id] <= 0) delete P.inv[id]
  }
  const addItem = (id, n = 1) => {
    if (!ITEMS[id]) return 0
    n = Math.min(n, room(P, id))
    if (n <= 0) return 0
    P.inv[id] = (P.inv[id] || 0) + n
    return n
  }
  // arsenal.js 用的環境（本體 game.js 的 ctx 裡它會用到的部分）
  const me = { trial: null, alive: true, swim: false, drink: null, atk: null, cast: null, dodge: null, rush: null, x: 0, z: 0, get combat() { return !!inCombat() } }
  const ctx = {
    P,
    me,
    ITEMS,
    ui: { toast: (t) => say('toast', t), sfx: (k) => sfx(k), loot: (t, ic) => say('loot', t, ic), log: (t) => say('log', t) },
    take,
    addItem,
    save: () => changed(),
    refresh: () => applyGear(),
    quest: () => {},
    lookWp: () => WP,
    setWp: () => {},
    busy: (k, t, txt, fn) => fn(),
    applyLook: () => {},
  }
  Ars.init(ctx, [{ name: WP_NAME }], [0, 0])

  // 本體 game.js recalc6 的匯總（這裡只有 arsenal 的來源：武器階級、獸飾、披肩）
  const G = gear || { dmg: 1, heavy: 1, crit: 0, act: 1, dr: 0 }
  function applyGear() {
    const m = { hp: 0, st: 0, mp: 0, mpRegen: 0, stRegen: 0, dmg: 1, heavy: 0, act: 0, crit: 0, dr: 0, guard: 0, loot: 0, ooc: 0, steady: 0, enCost: 1 }
    Ars.mods(m)
    G.dmg = m.dmg
    G.heavy = 1 + m.heavy
    G.act = Math.max(0.5, 1 + m.act)
    G.crit = m.crit
    G.dr = clamp(m.dr, 0, DR_CAP)
  }

  function save() {
    if (!store) return
    try {
      store.setItem(key, JSON.stringify({ v: 1, gold: P.gold, inv: P.inv, h6: Ars.save(), swords: P.swords, style: P.style, ld: P.lastDeath, bag: P.bag }))
    } catch (e) {}
  }
  function load() {
    let d = null
    try {
      d = store && JSON.parse(store.getItem(key) || 'null')
    } catch (e) {}
    P.gold = 0
    P.inv = {}
    if (d && typeof d === 'object') {
      P.gold = Math.max(0, num(d.gold, 0) | 0)
      if (d.inv && typeof d.inv === 'object') for (const id in d.inv) if (ITEMS[id]) { const n = Math.max(0, num(d.inv[id], 0) | 0); if (n) P.inv[id] = Math.min(n, (ITEMS[id].max) || 9999) }
      P.lastDeath = Math.max(0, num(d.ld, 0))
      const b = d.bag
      P.bag = b && typeof b === 'object' && num(b.until, 0) > now() ? { x: num(b.x, 0), y: num(b.y, 0), gold: Math.max(0, num(b.gold, 0) | 0), until: b.until } : null
    }
    // 款式就是背包的所有權清單，不重複寫入素材欄。整備、獸飾仍只讀寫 wps[0]。
    P.swords = SWORDS.filter(s => Array.isArray(d?.swords) && d.swords.includes(s.id)).map(s => s.id)
    P.style = P.swords.includes(d?.style) ? d.style : ORIGINAL.id
    onStyle(swordStyle(P.style).tint)
    Ars.load(d && d.h6, WP) // 沒有存檔＝手上這把，零階
    applyGear()
  }
  load()

  const api = {
    P,
    gear: G,
    msgs,
    on(f) {
      subs.add(f)
      return () => subs.delete(f)
    },
    count: (id) => P.inv[id] || 0,
    room: (id) => room(P, id),
    // 撿到東西（掉落物）：回傳實際放進背包的 [[id, n]]
    gain(gold, items) {
      const got = []
      if (gold > 0) P.gold += gold | 0
      for (const [id, n] of items || []) {
        const k = addItem(id, n)
        if (k) got.push([id, k])
      }
      changed()
      return got
    },
    // 本體 game.js buy
    buy(id) {
      const it = ITEMS[id]
      if (!it || !it.buy) return false
      if (room(P, id) < 1) {
        say('toast', it.once ? '已擁有' : '背包已滿')
        sfx('deny')
        return false
      }
      if (P.gold < it.buy) {
        say('toast', '金幣不夠')
        sfx('deny')
        return false
      }
      P.gold -= it.buy
      addItem(id)
      sfx('buy')
      changed()
      return true
    },
    // 本體 game.js sell（all＝全賣）
    sell(id, all) {
      const it = ITEMS[id],
        n = all ? P.inv[id] : 1
      if (!it || !it.sell || !(P.inv[id] > 0)) return false
      take(id, n)
      P.gold += it.sell * n
      sfx('sell')
      changed()
      return true
    },
    // 本體 game.js useItem／drinkDone（治療藥水、獸肉）；獸飾、披肩照本體的提示
    canUse: (id) => !!(ITEMS[id] && (ITEMS[id].heal || ITEMS[id].regen || ITEMS[id].kind === 'cloak')),
    potLeft: () => Math.max(0, (P.potCd - now()) / 1000),
    use(id, hp01 = 0) {
      const it = ITEMS[id]
      if (!it || !(P.inv[id] > 0)) return false
      if (it.kind === 'cloak') return done(Ars.wearCloak(id))
      if (it.tp) {
        say('toast', '請在大地圖的亮區選擇傳送地點')
        return false
      }
      if (!it.heal && !it.regen) {
        say('toast', it.kind === 'charm' ? '獸飾要請布洛克裝到武器上' : '這個道具現在還用不到')
        return false
      }
      if (id === 'qpot') {
        const ql = Math.max(0, (P.qCd - now()) / 1000)
        if (ql > 0) {
          say('toast', `速效藥水冷卻中，還剩 ${Math.ceil(ql)} 秒`)
          return false
        }
        if (hp01 >= 0.999) {
          say('toast', '生命已滿')
          return false
        }
        const fin = () => {
          if (!(P.inv.qpot > 0)) return false
          take('qpot', 1)
          P.qCd = now() + QUICK.cd * 1000
          sfx('qpot')
          changed()
          return true
        }
        if (!heal) return fin()
        return heal(QUICK.heal, 0.05, false, 0, fin) !== false
      }
      const left = api.potLeft()
      if (left > 0) {
        say('toast', `${it.name}冷卻中，還剩 ${Math.ceil(left)} 秒`)
        return false
      }
      if (hp01 >= 0.999) {
        say('toast', '生命已滿')
        return false
      }
      const K = id === 'potion' ? SLOW : MEAT
      // 本體：喝藥／進食要 POTION.use 秒的動作，做完才扣道具、開始冷卻（被打中斷不扣）；沒有戰鬥那邊（heal 未給）就直接生效
      // 做完動作時道具已經不在（例如進食中賣掉）→ 回 false，戰鬥那邊就不回血、不進冷卻
      const finish = () => {
        if (!(P.inv[id] > 0)) {
          say('toast', '道具已經不在背包裡，沒有回復')
          return false
        }
        take(id, 1)
        P.potCd = now() + K.cd * 1000
        sfx(id === 'potion' ? 'potion' : 'heal')
        changed()
        return true
      }
      if (!heal) return finish()
      return heal(K.heal, K.dur, id !== 'potion', id === 'potion' ? SLOW.use : POTION.use, finish) !== false
    },
    qLeft: () => Math.max(0, (P.qCd - now()) / 1000),
    // 傳送卷軸：施放完成才扣一張（中斷不扣）；扣不到（例如施放中賣掉、存檔被換掉）回 false，就不傳送
    useScroll() {
      if (!(P.inv.tpscroll > 0)) {
        say('toast', '背包裡沒有傳送卷軸')
        return false
      }
      take('tpscroll', 1)
      sfx('scroll')
      changed()
      return true
    },
    // 快速回復（本體 quickHeal）：戰鬥中喝藥水（沒有才吃肉）；沒在戰鬥先吃肉
    quickId(includeCooling = false) {
      // 提示和快捷鍵都只選能用的道具。獸肉與治療藥水共用冷卻，速效藥水獨立。
      const fast = P.inv.qpot > 0 && (includeCooling || api.qLeft() <= 0) ? 'qpot' : ''
      if (!includeCooling && api.potLeft() > 0) return fast
      const slow = P.inv.potion > 0 ? 'potion' : ''
      const food = P.inv.meat > 0 ? 'meat' : ''
      return inCombat() ? fast || slow || food : food || slow || fast
    },
    quick(hp01 = 0) {
      // 全在冷卻時仍由 use 顯示剩餘秒數，和背包真的沒有道具區分。
      const id = api.quickId() || api.quickId(true)
      if (!id) {
        say('toast', '沒有可用的回復道具')
        return false
      }
      return api.use(id, hp01)
    },
    // 單手劍款式共用本體 arsenal.js 的整備與獸飾
    buySword(id) {
      const s = SWORDS.find(s => s.id === id)
      if (!s || P.swords.includes(id) || P.gold < s.price) return false
      P.gold -= s.price
      P.swords.push(id)
      sfx('buy')
      changed()
      say('sword', s.name + '已放入背包，可在「當前裝備」換上')
      return true
    },
    equipSword(id) {
      if (id === P.style || (id !== ORIGINAL.id && !P.swords.includes(id))) return false
      if (inCombat()) {
        say('toast', '脫離交戰後才能換劍')
        return false
      }
      P.style = id
      changed()
      onStyle(swordStyle(id).tint)
      return true
    },
    weaponTint: () => swordStyle(P.style).tint,
    weapon: () => ({ wp: WP, name: P.style === ORIGINAL.id ? WP_NAME : WP_NAME + '・' + swordStyle(P.style).name, t: Ars.tierOf(WP), c: Ars.charmOf(WP), dmg: Ars.tierDmg(Ars.tierOf(WP)) }),
    upgradeInfo: () => Ars.upgradeInfo(WP),
    // 本體 arsenal.js 有些動作（例如做獸飾）只改記憶體不呼叫存檔，成功後一律存一次
    // 試玩版（製作人 12-15 選 C）：第一幕只開放到一階整備；二階要鐵礦、第一幕沒有來源
    DEMO_TIER: 1,
    upgrade: () => {
      if (Ars.tierOf(WP) >= 1) {
        say('toast', '試玩版只開放到一階，二階以上在正式版開放')
        return false
      }
      return done(Ars.upgrade(WP))
    },
    charmCheck: (id) => Ars.charmCheck(id),
    makeCharm: (id) => done(Ars.makeCharm(id)),
    setCharmCheck: (id) => Ars.setCharmCheck(WP, id),
    setCharm: (id) => done(Ars.setCharm(WP, id)),
    removeCharm: () => done(Ars.removeCharm(WP)),
    matRows: (m) => Ars.matRows(m),
    // 只開放第一幕的配方。由本體統一扣款、扣素材、發放並穿上。
    cloakCheck: (id) => id === 'cloak_wolf' ? Ars.cloakCheck(id) : '第二幕開放',
    makeCloak: (id) => id === 'cloak_wolf' && Ars.makeCloak(id),
    wearCloak: (id) => done(Ars.wearCloak(id)),
    // 倒下（本體 game.js die）：5 分鐘內再倒不重複扣；扣 3% 金幣，留在倒下的地方 15 分鐘（只留最新的一袋）
    // 是否在倒下保護期（復活後 5 分鐘內）：戰鬥那邊在扣經驗前先問，經驗與金幣用同一個判定
    inGrace: () => P.lastDeath > 0 && now() - P.lastDeath < 300000,
    died(x, y) {
      const grace = P.lastDeath > 0 && now() - P.lastDeath < 300000
      const gold = grace ? 0 : Math.floor(P.gold * 0.03)
      if (!grace) P.lastDeath = now()
      if (gold > 0) {
        P.gold -= gold
        P.bag = { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, gold, until: now() + 15 * 60000 }
      }
      changed()
      return gold
    },
    // 撿回錢袋（本體 1.8 公尺內）
    bagCheck(x, y) {
      const b = P.bag
      if (!b) return 0
      if (now() > b.until) {
        P.bag = null
        changed()
        return 0
      }
      if (Math.hypot(b.x - x, b.y - y) >= 1.8) return 0
      P.gold += b.gold
      sfx('bagReturn')
      P.bag = null
      changed()
      return b.gold
    },
    reload: load,
    save,
  }
  return api
}
