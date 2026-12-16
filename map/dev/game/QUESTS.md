# T33　第一幕主線接線與試玩版差異

基於 main `2a891f1`，只新增 map/dev/game 檔案。資料、引擎、UI 都能直接用靜態 HTTP 載入。正式地圖、角色存檔、演出與戰鬥由 Claude 接。以下範例的遊戲回呼需替換成專案自己的函式。

## 最小接線

在 map/index.html 的 head 放 `<link rel="stylesheet" href="./dev/game/quest_ui.css">`。在角色資料讀好、初始 setTide 完成後初始化一次。模組和 JSON 不需 three 或模型 gate。

```js
const [{ createQuestEngine }, { mountQuestUI }, data] = await Promise.all([
  import('./dev/game/quest.mjs'),
  import('./dev/game/quest_ui.mjs'),
  fetch('./dev/game/quests_act1.json').then(r => {
    if (!r.ok) throw Error('任務資料 ' + r.status)
    return r.json()
  })
])
let target = null, elapsed = 0, paused = false
const q = createQuestEngine(data, {
  key: 'realmclimb.act1.v1.' + characterId,
  onEvent(e) {
    if (e.type === 'setMarker') {
      target = e.marker
      replaceQuestMarker(target)
    }
    if (e.type === 'giveXP') awardQuestXP(e.quest, e.amount)
    if (e.type === 'playEvent') queueQuestScene(e)
  }
})
const ui = mountQuestUI(q, {
  journalCode: () => 'KeyJ', // 改成讀當前按鍵設定的 KeyboardEvent.code
  onModal(open) {
    paused = open
    if (open) clearHeldInputs() // 清移動、蓄力、滑鼠按住等輸入
  }
})
q.tide(tide)
q.sync() // 首次送出 setMarker，讀檔也呼叫
ui.update(P.X, P.Y)

function questTick(dt) {
  elapsed += dt
  if (elapsed < .25 || paused) return
  elapsed = 0
  q.enter(P.X, P.Y)
  ui.update(P.X, P.Y)
}

function useQuestTarget() {
  const m = target
  if (paused || !m || Math.hypot(P.X - m.x, P.Y - m.y) > m.radius) return false
  if (m.on === 'talk') return q.talk(m.id)
  if (m.on === 'interact') return q.interact(m.id)
  return false
}
```

- frame 裡移動後呼叫 questTick(dt)，setTide 更新後送 q.tide(tide)。若 q 尚未建好，先略過，初始同步補送。只用地圖 P.X、P.Y。UI 距離是平面直線距離。
- 在按鍵設定的互動鍵或觸控互動按鈕呼叫 useQuestTarget，按下沿一次，忽略 repeat。顯示附近互動提示可用 target.name 與 target.radius。對話與物件輸入是遊戲已判定可互動的事件，引擎不再量距。對會移動的 NPC，可先以實際相鄰 NPC 的 ID 呼叫 q.talk。只有 enter 自行判距。未對應或門檻不符回 false。item(id) 供 on 為 item 的步驟使用，本批不要求背包另送物品。
- marker 可為 null，換目標先清舊標記。只有 on 為 talk 才把 icon 掛到該 NPC 頭上，接任務為「！」，任務中對話或交件為「？」。其他 on 用世界目標點，choice 不需標。隱藏原 MAIN 01～04 全亮的示意 pin。預設半徑 3 m，例外看 targets。post 是巡守哨互動代理，別再把標記放到城裡的蓋文。
- 日誌預設 J，也能直接呼叫 ui.toggleJournal()。預設 capture 監聽 keydown。若統一派鍵則傳 listen:false，在遊戲處理按鍵前先呼叫 ui.handleKey(e)，回 true 時 preventDefault 並直接 return。Enter、空白或點對白前進，選項可按數字列 1、2 或點選。Esc 關日誌或取消一般對話，強制抉擇須選完。UI 開啟期間停玩家移動、受擊與攻擊，保留繪製、演出與放開按鍵。讀檔即可能觸發 onModal，回呼不要引用尚未賦值的 ui。
- 追蹤欄用 CSS 變數 --quest-top、--quest-right 避開工具面板。切角色先 ui.destroy()，清掉遊戲的目標、舊事件和計時器，再用新 key 初始化。無 UI 的測試用 q.view().dialog 讀 lines、choices，逐句顯示後 q.confirm()，有選項則 q.confirm(0 或 1)，q.cancel() 可中止普通對話。

## 逐步通關與演出

括號是 X、Y。每個接取、對話或有文字的互動都要看到最後確認才推進。所有位置與半徑以 [JSON](quests_act1.json) 為準。

|主線|順序|暫定 XP|
|---|---|---:|
|01 拾得者收|伊蓮 → 露米選擇信件保管 → 西門蓋文 → S5 (420,250) → 伊蓮|100|
|02 草地上的第二串腳印|露米 → S5 → 進入 tracks (382,214) → nest 空巢 (290,120) 取信和郵袋 → post 巡守哨 (260,330) 蓋文|400|
|03 退潮時才露出的路|凱爾 → 莫德婆婆 → TP1 (632,224) → 進入 mud (610,365) → ST1 (620,372) 低潮直讀，其餘潮位先拓印，選圖註後當場完成|900|
|04 遠岸的第一盞燈|博特 → L2 (585,352) 裝燈確認 → 再互動三次 → 選擇 → 擊敗指定 lynx → 進入 north (575,320) → 瑟琳照護廊交付|1300|

onEvent 收到的 e.type 有 accepted、completed（quest、title）、giveXP（quest、amount）、setMarker（marker）、change、hint（text）、saveError（error）與 playEvent。可用 q.subscribe(fn) 加聽，回傳取消函式。事件同步發送，演出應排隊，回呼請勿阻塞、拋錯或同步回灌任務。以下是 playEvent 的 e.id，亦帶 quest、step（從零起算）、target。

|事件順序|遊戲端建議|
|---|---|
|mailKnocks、tracksFound、mailbagRecovered、mudFound、mapUpdated|步驟完成後的音效或紀錄。敲擊文字已寫入對話，若要聲畫同步可在開 S5 對話時播，完成時勿重播。02 不生成任何掘獸。|
|signalNorth、signalFlash × 3|朝北固定鏡座，依 e.count 為 1、2、3 逐次閃光。每次按下才算一次。|
|firstLightReply → lynxImpact → gavinInjured|第三閃後同一輪依序送出。遠岸只閃 LAMPS[0] (702,352)，隨後菁英撞台，呼叫 window.__act1.obsBroken(true)，蓋文輕傷。此刻自動顯示露米的抉擇對話。暫勿開放傷害，若演出有時長，將後續開戰排在演出後。|
|lynxFight|選完才開戰，沿用同一隻任務菁英。e.flags.reply 為 clear（守燈）或 partial（救人）。在 combat.js 共用死亡入口 mobDie(m,dir) 僅對任務個體送 q.kill('lynx')，不要讓其他野外夜鉤猞代交。|
|lumiTakesGavin → act1Complete|擊敗後露米帶蓋文回城，玩家經北門找瑟琳報信。沒有接人或跟隨判定。act1Complete 先於 giveXP 與 completed，勿在此同步換頁或清存檔。|

### 讀檔

每次有效進度（含每閃）存 localStorage。q.view() 提供 quest、step、count、flags、completed、marker、objective、hint、dialog。未確認一般對話重談，強制選項開機自動恢復。潮位由地圖同步，sync 不補發 XP 或演出。新角色別共用預設 key。重開試玩需一起重置該角色任務與經驗，不清整站儲存。

- 等觀測台模型實際載好後，依 flags.obsBroken 還原撞壞版，依 flags.injured 顯示傷勢。04 在 choice 等選擇，kill 則補回可打的任務菁英，enter 或最後 talk 則還原北門或瑟琳的報信目標。戰鬥失敗重生同樣依 kill 補怪，別要求重新閃燈。避免同場出現兩隻任務菁英。
- flags.letter 為 file 或 keep，flags.mapNote 為 warning 或 route，flags.reply 留給第二幕。quest 為 null 表示試玩結束。進度與角色 XP 分開寫入，遊戲端請依角色與任務 ID 去重，讀檔以 completed 核對漏發。儲存空間不足時顯示警示，當次仍可在記憶體推進。

## 製作人確認與待補

參照 rebuild-astra `ede3b8c` 的「第一層_艾柏原野_完整設計（最新）」主線總表與人物口頭禪、NPC清單、地圖/地圖配置、地圖/城鎮配置。原文定下郵筒三響、石碑刻字、北向三閃、撞台輕傷、回信清晰度、回城照護。以下是試玩版補寫或取捨。

- 12:59 更正優先。02 只有拖痕、爪痕及空巢。**待補**為掘獸出場、幼獸推信、是否傷害掘獸與蓋文評價。此版沒有掘獸生成、擊殺條件或相關評價旗標。
- 各任務獎勵未見定值，暫依 js/data08.js 的 Lv.1～4 各升一級需求給 100、400、900、1300，合計 2700 XP，不含戰鬥。若另計打怪或有新升級表，製作人可調 JSON 的 xp。
- 補寫全部逐句台詞、信中文字、信件保管與地圖註記選項及回應。01 假定開局已拾信。接取與交付位置、露米交辦 02、巡守哨代理、拖痕與泥痕中繼點、互動半徑、石碑當場結算、03 結束回博特取件、瑟琳收尾均為試玩安排。現有 NPC 和 TP1 用地圖實座標，未照舊城鎮圖移位。
- 03 拓印後記錄 flags.rubbing = pending 與下次低潮的時間戳 rubbingDue（毫秒，由 nextLowAt 提供）。低潮或讀檔已過期時由 q.tide 解讀，改成 read、移除時間戳，發出一次 rubbingRead（lines 為原碑文）。日誌可重看，不補發經驗。開發模式手動切潮，不計時。直接讀碑與舊檔無此欄位。
- 04 方向由安裝自動校北，三次獨立按鍵無倒數。陪同、扶傷與物品暫靠事件和任務階段表示，不強制背包格數、跟隨距離或額外刷怪。第一盞回光即為遠岸事件，其他六燈留給 05。

執行 `node --test map/dev/game/quest.test.mjs`。兩條選項路線包含錯誤目標、取消、潮位中途變化、第二閃及抉擇時讀檔、已完成重載與獎勵去重。另在 Chromium 獨立掛載 UI，以鍵盤與點擊走完四任務、測改鍵與抉擇重整。正式地圖實走及戰鬥演出仍待接線後驗收。

### 地圖站點抽查

在上述 main 版本以 Chromium 載入正式地圖，測試頁掛入引擎與 UI，低潮下逐點用 walkTop、blocked 與 waterAt 搜尋半徑內的無阻擋候選，忽略活動生物。全部目標都找到候選，包含巡守哨 (261.87,328.75)、潮位柱南側甲板 (632,225.5)、觀測台旁 (585,353.75)。直接餵入任務事件與鍵盤確認後，completed 為 01～04，無頁面錯誤。這次檢查沒有模擬全程步行，夜鉤猞死亡也由測試送入。
