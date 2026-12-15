// 12-15 試玩版：傳送點（製作人 12-15 20:11 決定：夜鉤猞旁不設復活點，改由瑟琳的藥草屋賣「傳送卷軸」，可傳送到曾經走到過的地方）。
// 「到過的地方」＝下面這些地圖上已有名稱的地點（地名照 index.html 的 MARK 地名標籤、任務目標 quests_act1.json、創角頁的出生點）。
// 走進某地點的解鎖半徑就記下；落點（lx, ly）另外指定：可站立、不在水裡、不在牆內、遠離常駐敵對生物。
// 萊特岬觀測台的落點放在夜鉤猞戰場外（牠在 (592,343) 出現，已交戰的野獸 45 m 內會追；落點離牠 50 m 以上）。
// 存在 localStorage rc_wp（rc_ 開頭，雲端存檔會一起帶走）：{ cid, ids }；角色編號 rc_cid 不同（重新創角）就當成沒有解鎖過。
// 不碰 DOM，可在 node 測試。

export const KEY = 'rc_wp'
// [id, 名稱, 解鎖中心 X, Y, 解鎖半徑 m, 落點 X, Y, 落地面向（度，同開發用傳送表：0＝往 +Y）]
export const WAYPOINTS = [
  ['wgate', '艾柏城西門外', 470, 243, 20, 470, 243, 25],
  ['bell', '回潮鐘樓（艾柏城中心）', 565, 255, 18, 558, 247, 30],
  ['sbridge', '南橋', 540, 150, 18, 540, 160, 0],
  ['dock', '城碼頭潮位柱', 632, 228, 15, 624, 232, 90],
  ['ngate', '艾柏城北門', 575, 312, 15, 572, 292, 0],
  ['mailbox', '舊郵筒（梅朵原）', 420, 250, 20, 424, 252, 270],
  ['post', '梅朵原巡守哨', 260, 330, 20, 266, 326, 270],
  ['light', '萊特岬觀測台', 585, 352, 22, 538, 340, 90],
].map(([id, name, x, y, r, lx, ly, yaw]) => ({ id, name, x, y, r, lx, ly, yaw }))
export const byId = (id) => WAYPOINTS.find((w) => w.id === id) || null

// 施放：1.5 秒，期間移動、翻滾、被打中就中斷（不扣卷軸）
export const CAST = 1.5
export const PRICE = 30

export function createWaypoints({ store = globalThis.localStorage, key = KEY, cid = () => '', onUnlock = () => {} } = {}) {
  let ids = new Set()
  let owner = ''
  function load() {
    ids = new Set()
    owner = cid() || ''
    let d = null
    try {
      d = store && JSON.parse(store.getItem(key) || 'null')
    } catch (e) {}
    if (d && typeof d === 'object' && Array.isArray(d.ids) && (d.cid || '') === owner) for (const id of d.ids) if (byId(id)) ids.add(id)
  }
  function save() {
    if (!store) return
    try {
      store.setItem(key, JSON.stringify({ cid: owner, ids: [...ids] }))
    } catch (e) {}
  }
  // 換角色（重新創角換了 rc_cid）→ 重新讀（不同角色＝清空）
  function sync() {
    if ((cid() || '') !== owner) load()
  }
  load()
  return {
    // 每隔一段時間丟主角位置進來；新解鎖的回傳陣列
    enter(X, Y) {
      sync()
      const got = []
      for (const w of WAYPOINTS) if (!ids.has(w.id) && Math.hypot(X - w.x, Y - w.y) <= w.r) { ids.add(w.id); got.push(w) }
      if (got.length) {
        save()
        for (const w of got) onUnlock(w)
      }
      return got
    },
    has: (id) => (sync(), ids.has(id)),
    // 介面用：全部地點、各自是否已解鎖
    list: () => (sync(), WAYPOINTS.map((w) => ({ ...w, on: ids.has(w.id) }))),
    count: () => (sync(), ids.size),
    reset() {
      ids = new Set()
      owner = cid() || ''
      save()
    },
    reload: load,
  }
}
