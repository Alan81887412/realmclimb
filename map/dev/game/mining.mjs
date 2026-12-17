// 12-17 製作人 C2-B：野外鐵礦脈＋礦鎬（試玩版鐵礦的第二個來源；第一個是鐵匠布洛克直接賣，見 inventory.mjs SHOPS.brock）。
// 規則照遊戲本體 js/data06.js：GATHER.ore_iron 敲一下 2 秒、要礦鎬、敲過的礦點 300 秒後長回；GATHER_K.big 6% 敲到大塊得 3 塊。
// 本體描述「峽谷岩壁的鏽色礦脈」→ 放在伯恩溪谷兩段岩壁的崖口（站在崖頂就敲得到，不用下水）：
//   下游（梅朵原西緣，Lv1–5 附近，離艾柏城近）3 處；上游（薩洛坡，溪谷最深、岩壁最高那段）4 處。
// 每位玩家各自計（不同玩家互不搶礦）。狀態存 localStorage rc_mine（雲端存檔會帶走所有 rc_ 鍵），重新整理不會讓礦脈提早長回。
// 不碰 DOM、不碰 three，可在 node 測試；畫面、互動、動作在 index.html「12-17 野外鐵礦脈」那段。
import { GATHER, GATHER_K } from '../../../js/data06.js'

export const KEY = 'rc_mine'
export const ORE = 'ore_iron'
export const TOOL = GATHER.ore_iron.tool // 'pickaxe'
export const MINE_T = GATHER.ore_iron.t // 2.0 秒
export const REGROW = GATHER.ore_iron.re // 300 秒
export const BIG = GATHER_K.big // 0.06
export const BIG_N = GATHER_K.bigN // 3
export const REACH = 2.8 // 離礦脈中心 2.8 m 內可敲（本體 reach 2.3 量到礦點邊；礦脈岩塊半徑約 1.2 m、碰撞 0.8 m，站在岩塊旁就敲得到）
export const CHOP = 1.0 // 一次敲礦揮兩下：每下 1 秒

// 兩處礦區（小地圖畫一個「礦」字）＋各礦點。X、Y 是岩壁上的位置；face 是礦脈朝向（朝溪心，和 P.head 同一套：方向向量 (sin, cos)）
export const CLUSTERS = [
  { id: 'low', name: '伯恩溪谷・下游礦脈', X: 384.5, Y: 347.5 },
  { id: 'high', name: '伯恩溪谷・薩洛坡礦脈', X: 358.9, Y: 513.2 },
]
// 位置：崖口邊緣（岩脈露在崖口上，田野上、溪谷裡都看得到；站在崖頂平地就敲得到）
export const VEINS = [
  { id: 'L1', c: 'low', X: 381.0, Y: 352.4, face: 1.01 },
  { id: 'L2', c: 'low', X: 384.6, Y: 347.6, face: 1.01 },
  { id: 'L3', c: 'low', X: 387.8, Y: 342.5, face: 1.01 },
  { id: 'H1', c: 'high', X: 356.7, Y: 521.9, face: -1.8 },
  { id: 'H2', c: 'high', X: 357.7, Y: 516.0, face: -1.8 },
  { id: 'H3', c: 'high', X: 359.4, Y: 510.2, face: -1.8 },
  { id: 'H4', c: 'high', X: 361.8, Y: 504.6, face: -1.8 },
]
export const veinById = (id) => VEINS.find((v) => v.id === id) || null

const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d)

// now() 回傳毫秒（Date.now）；rand 可注入（測試用）
export function createMining({ store = globalThis.localStorage, key = KEY, now = () => Date.now(), rand = Math.random } = {}) {
  let used = {} // id → 長回的時間（毫秒）
  function load() {
    used = {}
    try {
      const o = JSON.parse((store && store.getItem(key)) || '{}')
      for (const v of VEINS) {
        const t = num(o && o[v.id], 0)
        // 長回時間最多 REGROW 秒之後（存檔被改成很久以後、或本機時鐘往回調，都不會讓礦脈永遠不長）
        if (t > now()) used[v.id] = Math.min(t, now() + REGROW * 1000)
      }
    } catch (e) {}
  }
  function save() {
    try {
      const o = {}
      for (const id in used) if (used[id] > now()) o[id] = used[id]
      if (store) store.setItem(key, JSON.stringify(o))
    } catch (e) {}
  }
  load()
  // 還要幾秒長回（0＝可以敲）
  const left = (id) => Math.max(0, ((used[id] || 0) - now()) / 1000)
  const ready = (id) => !!veinById(id) && left(id) <= 0
  // 敲完一次：回傳得到幾塊（1，大塊 BIG_N），礦點進入長回；不能敲回 0
  function take(id) {
    if (!ready(id)) return 0
    const n = rand() < BIG ? BIG_N : 1
    used[id] = now() + REGROW * 1000
    save()
    return n
  }
  // 礦區還有幾處可敲（小地圖、提示用）
  const readyIn = (cid) => VEINS.filter((v) => v.c === cid && ready(v.id)).length
  return { load, left, ready, take, readyIn, save }
}

// 提示文字：有礦鎬、礦脈可敲 →「敲礦（鐵礦脈）」；沒礦鎬 →「需要礦鎬」（按下去再跳提示告訴他去布洛克的鋪子買）；已敲空 → 幾分幾秒後長回
export function promptText({ hasTool, left }) {
  if (left > 0) {
    const s = Math.ceil(left), m = Math.floor(s / 60), r = s % 60
    return `鐵礦脈（已敲空，${m ? m + ' 分 ' : ''}${r} 秒後長回）`
  }
  return hasTool ? '敲礦（鐵礦脈）' : '鐵礦脈（需要礦鎬）'
}
