# 地圖整合回歸

需 Python 3、Python Playwright、Chromium、curl、Node.js、three@0.128.0 與 ws。從儲存庫根目錄執行，若 npm 套件裝在外面，以 `THREE`、`WS_PATH` 指向各自的套件絕對路徑。

```sh
python3 map/dev/test/run_all.py
python3 map/dev/test/run_all.py --quick --out /tmp/rc-quick
python3 map/dev/test/run_all.py --quick --slow --out /tmp/rc-weak
python3 map/dev/test/mp/party_weak.py /tmp/rc-party-weak
```

依序檢查戰鬥注入、版本章、`dev/game`、`mp`、`dev/test/mob` 的所有 `*.test.mjs`，再跑 smoke、帳號、存檔、組隊、特寫邀請、教學、實體按鍵與低中高三種追擊畫質。檢查不會改寫正式頁面。`--quick` 保留所有類別，存檔只跑輕量頁，追擊只跑 low。

加上 `--slow` 才會執行 `party_weak`。一個地圖頁和兩個輕量 bot 使用獨立瀏覽器環境，三端都載入正式組隊、聊天和連線模組。地圖保留邏輯更新，略過 3D 繪製。測試會比對三端的名單、邀請、提示，以及每人連發八句的順序與次數。依現有聊天規則，重連後以首份完整快照為界，之前的話視為歷史，不重播。

弱網測試只在自己的假中繼設定 `MP_WEAK=1`。每則遊戲訊息排程延遲 150～400 ms，按序轉送，每 25 次轉送捨棄一次（4%），另指定丟掉一次含第八句的聊天更新，確保測到補送。可用 `MP_SEED` 調整抖動序列，預設 138。加入、離開等連線控制訊息照常傳遞。另實際關閉指定玩家的 WebSocket 並拒絕其重連 3 或 6 秒，恢復時間還要加上正式用戶端的重試等待。中繼紀錄在 `weak/server.log`，單跑時則在指定輸出目錄的 `server.log`。

預設使用本機假後端的版本檢查（`FAKE_SAVEV=1`）。要驗舊版存檔路徑可設 `FAKE_SAVEV=0`。存檔、組隊依序使用本機連接埠 18797，可設 `MPPORT` 改用其他空閒埠。

組隊測試預設略過 3D 繪製，保留遊戲更新、介面與網路同步，避免軟體繪圖拖過邀請時限。需要含場景的組隊截圖時設定空值 `NO_RENDER=`。

開跑時印出紀錄目錄，未指定 `--out` 會建立獨立暫存目錄。各組輸出寫入同名 `.log`，存檔與組隊另有 `save/`、`party/`。單組失敗會列出最後 25 行並繼續，結尾在終端及 `summary.txt` 彙總各組結果和秒數。全部通過回傳 0，有失敗回傳 1。

# 全生物物理測試

在獨立測試頁執行。測試會移動主角和生物、觸發戰鬥，結束後保留手動模式。重跑前請重新載入頁面。

## 執行

在專案根目錄執行下列指令。現有的 `shot.mjs` 需要它指定的 Chrome、Puppeteer、地圖目錄與 three.js r128 本機檔案，預設頁面是 `/v6/index.html`。請確認該頁面對應要測的版本。

```sh
OUT="$(mktemp -d)" SHOTS='[]' EVAL="$(cat map/dev/test/creatures.js)" node map/dev/test/shot.mjs
```

頁面會印出以 `scn CREATURES ` 開頭的完整 JSON。由於 `shot.mjs` 只保留每則訊息的前 300 字，明細會超過此長度。以下範例把結果拆成短行，依序接回一份 JSON。切換效能測試時，把檔名換成 `perf.js`，結果變數換成 `window.__perf`。

```sh
OUT="$(mktemp -d)" SHOTS='[]' EVAL="(async () => {
  await $(cat map/dev/test/creatures.js)
  const json = JSON.stringify(window.__creatures)
  for (let i = 0; i < json.length; i += 240) console.log('scn DATA ' + json.slice(i,i+240))
})()" node map/dev/test/shot.mjs | sed -n 's/^scn DATA //p' | tr -d '\n'
```

若本機路徑不同，也可以在專案根目錄執行 `python3 -m http.server 8000 --bind 127.0.0.1`，用瀏覽器開啟 <http://127.0.0.1:8000/map/index.html?go&q=low>。等主角與場景載入後，在開發者工具主控台執行下列程式。頁面需要能載入 three.js 及其擴充套件。

```js
await import('./dev/test/creatures.js')
```

等到出現 `scn CREATURES` 再用 `console.table(window.__creatures)` 查看。若 5 分鐘內未載齊目前的 10 種生物，測試會列出缺少的物種並中止。

## 測試方式

依 `m.sp` 分組，每種取第一隻，分別從平地、斜坡、水邊與住宅旁開始遊走，各跑 300 格。灰狼與野豬另各叫出 3 隻圍攻 240 格。每格以 `manual(true)` 模式推進 1/30 秒，略過繪圖並更新受測骨架。圍攻後另留 150 格讓戰鬥狀態結束，這段不計分。測試沿用遊戲隨機遊走與攻擊，重跑時數字可能不同。

每種生物依場景各一列，最後附一列合計。10 種生物共 42 列場景、10 列合計。距離單位為公尺。

| 欄位 | 計算方式 | 通過標準 |
| --- | --- | --- |
| `sp`、`scene`、`frames` | 物種、場景、模擬格數。平地 `flat`、斜坡 `slope`、水邊 `bank`、住宅旁 `house`、圍攻 `attack`、合計 `all` | 覆蓋所有物種 |
| `clip`、`clipDetails` | 身體中線 5 點以生物站立高度呼叫 `blocked`，排除其他生物。任一點命中，該隻該格計 1 次。每列只輸出前 10 筆 | 0 次 |
| `toe` | 每隻取待機首格最低的 4 個末端骨頭。每格以各骨頭高度減去其下方的 `walkTop`，取最低值 | 原始位置供比對 |
| `sole`、`sunk` | 各腳先減去該腳在水平面待機首格的離地高度，再取最低值。戰鬥生物的基準包含遊戲待機貼地修正。估計腳底最低值低於 −0.05 時 `sunk` 為真 | 浮空中位數 ≤ 0.05，陷地最小值 ≥ −0.05 |
| `slip` | 每隻每個場景分腳求最低離地高度。前後兩格都低於該腳最低高度加 0.035，且身體有移動時，計算腳掌水平速度除以身體水平速度，取中位數 | ≤ 0.35，無樣本為 `null` |
| `stuck`、`stuckDetails` | 連續行走或追擊 90 格，累計移動距離小於 0.1。連續重疊的卡住區間只算一次，記錄首次達標格 | 0 次 |
| `push` | 圍攻時主角水平位移總和。排除格首或格末有擊退速度的格子、受擊當格及其後 15 格，再次受擊重新計時 | 0，未圍攻為 `null` |
| `contact` | 圍攻時任一隻與主角水平中心距離小於 `0.5 + m.cb.body * 0.85` 的格數。包含受擊與擊退，多隻同格只算一次 | 供比對，未圍攻為 `null` |

`toe` 和 `sole` 各列出中位數 `median`、最小值 `min`、最大值 `max`。圍攻每格有 3 隻的高度樣本。合計列從全部原始樣本重算中位數。估計腳底假設各腳待機時著地，若待機已偏斜或掌骨旋轉，仍需比對蒙皮。

穿模和卡住明細都含場景、格號（從 1 開始）、場內個體編號 `id`（從 0 開始）、地圖座標 `x,y`、遊走狀態 `st`、戰鬥狀態 `cb` 及抬升量 `lift`。穿模的 `points` 列出命中位置，0 為中心，正值朝前、負值朝後，乘以 `Math.max(0,(m.spec.len||1)*.4-.35)` 即與中心相距的公尺數（帶方向）。

## 每格效能

請使用另一個全新頁面，避免物理測試改變生物位置。沿用上面的執行環境。

```sh
OUT="$(mktemp -d)" SHOTS='[]' EVAL="$(cat map/dev/test/perf.js)" node map/dev/test/shot.mjs
```

`shot.mjs` 的 Puppeteer 指令逾時為 30 分鐘。雲端用 SwiftShader 軟體繪圖時，整輪可能超過此限制。這種環境建議直接開啟上面的測試頁，在主控台執行 `await import('./dev/test/perf.js')`，等第三筆 `scn PERF` 出現後讀取 `window.__perf`。每個場景跑 300 格，依序為城鎮中心 `town`、遠離生物 `remote`、野外 3 隻灰狼圍攻 `wolves`。圍攻排最後以免影響其他場景。`start` 是實際起點，`minDistance` 是整段最近的生物中心距離（公尺），遠景若小於 170 公尺就中止。

- `frame` 是以 `performance.now()` 量測 `__dbg.frame(1,1/30)` 的耗時（毫秒）。保留繪圖，每 30 格讓瀏覽器處理佇列，等待不計時。固定模擬步長不代表實際每格耗時。
- `stepMobs`、`cbUpdate`、`updTrees`、`updGrass`、`updLazy` 是各函式每格累計耗時（毫秒）。只暫時包裝可替換的全域函式，結束時還原。若無法替換，或地圖使用區塊內部的函式而未經包裝，結果為 `null`，原因列在 `unavailable`。在 `74bab07` 實測，五個函式都能從 `window` 取得，但 `frame` 呼叫的是主程式區塊內的版本，所以五項都為 `null`。若將來包裝成功，計時解析度也可能讓短函式顯示 0。
- `calls`、`triangles` 分別取自每格更新後的 `renderer.info.render`，表示繪圖呼叫次數與三角形數。
- 各項的 `median` 是排序後第 150、151 筆平均，`p95` 是第 285 筆。比較時請固定瀏覽器、硬體、視窗大小與畫質。總耗時包含提交繪圖指令與可能的佇列等待，無法單獨代表 GPU 完成一格的時間。

## 狼皮短肩披穿模驗收

使用上面的 Playwright、Chromium 和 three 依賴。從儲存庫根目錄執行，建議每次用不同的輸出目錄。

```sh
python3 map/dev/test/hero/cloak.py --out /tmp/cloak-before
python3 map/dev/test/hero/cloak.py --out /tmp/cloak-one --looks f201 --widths 115 --swords copper
```

接入後加上 `--cloak-node 實際節點名稱`，填主角底下披肩物件的 Three.js name。腳本會等到該節點及其祖先可見、下方有可見網格，並逐姿勢檢查。未指定時只驗證披肩已穿戴，供模型到位前拍基準圖。兩種模式都要人工比對穿插。

開啟輸出目錄的 `index.html` 看正面、持劍側與背面，點圖放大。每組另存 `poses.json`，可查動作名稱、拔劍進度、敲礦時間與武器狀態。預設 640 × 640，可用 `--size` 改邊長。

- `--looks` 支援男性短髮 m1、女性精靈長直髮 f14 和女性冠編長髮 f201，依創角可選的髮型分組。
- `--widths` 支援 85、115。身高與頭部採預設值。
- `--swords` 支援 plain 原劍、steel 青鋼、copper 赤銅。
- 完整矩陣共 18 組，每組 9 個姿勢、3 個角度，共 486 張。每個體型使用獨立本機訪客存檔、關閉多人，以 low 載入正式地圖並補足測試用金錢與材料。攝影時單獨渲染主角與子物件，固定光源，三視角之間不推進動作。

先對照背劍、拔劍、收劍三排，查髮尾、護手與上背的前後層次。再看第三段直劈起手與判定時的右肩、領口、繫扣。最後看舉鎬、兩次敲擊、換回原劍，確認披肩沒有消失、被手臂拖走或卡進背架。截圖取離散時刻，仍須另看連續播放時的短暫穿插。

### 披肩模型接入前的基準圖

| 組合 | 正面 | 持劍側 | 背面 |
|---|---|---|---|
| 男 115% 青鋼直劈 | ![正](../docs/t157/m1-115-steel-chop-front.jpg) | ![側](../docs/t157/m1-115-steel-chop-side.jpg) | ![背](../docs/t157/m1-115-steel-chop-back.jpg) |
| 精靈長直髮 115% 赤銅拔劍 | ![正](../docs/t157/f14-115-copper-draw-front.jpg) | ![側](../docs/t157/f14-115-copper-draw-side.jpg) | ![背](../docs/t157/f14-115-copper-draw-back.jpg) |
| 冠編長髮 85% 原劍換鎬第一敲 | ![正](../docs/t157/f201-85-plain-hit1-front.jpg) | ![側](../docs/t157/f201-85-plain-hit1-side.jpg) | ![背](../docs/t157/f201-85-plain-hit1-back.jpg) |
