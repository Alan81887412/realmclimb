# 指派給 Codex 的工作（12-14）

分支：`codex-work`，PR 目標分支：`creature-physics-1`。完成後由 Claude 審查、合併。
**不要修改** `map/index.html`、`map/dev/combat/combat.js`（Claude 正在改），也不要改遊戲規則與數值。

## 任務 1：合併工具改用專案內的唯一來源（審查第 13 點）
- 檔案：`map/dev/combat/inject.py`
- 來源固定為 `Path(__file__).parent / 'combat.js'`，目標預設為 `Path(__file__).parents[2] / 'index.html'`，也可以用參數指定。
- 保留既有行為：取代 `// ===== COMBAT BEGIN =====` 到 `// ===== COMBAT END =====` 之間；取代後用 `node --check` 檢查整段主程式，不通過就不寫入；先寫暫存檔再換名。
- 新增 `--check`：只比對 index.html 裡的區塊是否和 combat.js 完全相同，不寫入；不同時結束碼為 1，並印出第一個不同處。
- 保留 `extract`（從 index.html 取回 combat.js）。

## 任務 2：動作實驗室烤片段的時間修正（審查第 9 點）
- 檔案：`map/dev/lab/gait.js`（bakeClip）、`map/dev/lab/human.js`（111–117 行附近）
- 統一用 `t = i * duration / n` 取樣並寫入時間，最後一個 key 精確落在 duration。
- 循環片段：首尾姿勢要相同。單次片段：要確實取樣到最後一個姿勢。
- 只改時間取樣，不改步態或姿勢內容。

## 任務 3：全生物物理自動測試（新檔案）
- 新增 `map/dev/test/creatures.js`：在頁面內執行（給 `map/dev/test/shot.mjs` 的 EVAL 用），可用的除錯介面是 `window.__dbg`，見 index.html 的 `window.__dbg=`。
- 地圖上每一種生物（`__dbg.MOBS` 依 `m.sp` 分組）都要檢查：
  1. **穿模**：每格檢查身體中線 5 點（中心、前後各 ±0.5／±1 × `mobHalf(m)`），是否落在 `blocked(x,y,y,true)` 為真的位置。
  2. **浮空、陷地**：最低腳掌（每隻取最低的 4 個末端骨頭）離可站面（`walkTop`）的高度，統計中位數、最小值、最大值。
  3. **腳滑**：腳掌貼地時（離地 < 該腳最低高度 + 0.035 m）的水平速度 ÷ 身體速度。
  4. **卡住**：連續 3 秒想走（`m.st==='walk'` 或戰鬥追擊）但實際移動 < 0.1 m。
  5. **推擠主角**：灰狼、野豬叫出來圍攻時（`__dbg.cbSpawnWolves(3,'wolf'|'boar')`），主角在沒被打中的格子裡位移總和。
- 測試場景：每種生物各在平地、斜坡、水邊、建築旁跑遊走 300 格；戰鬥生物另跑圍攻 240 格。用 `__dbg.manual(true)` 後 `__dbg.frame(1,1/30)` 逐格執行（不要用即時迴圈）。
- 輸出：`console.log('scn CREATURES '+JSON.stringify(結果))`，結果是每種生物一列的表格，欄位就是上面五項。
- 另寫 `map/dev/test/README.md`，說明怎麼執行、每個欄位的意思、通過標準（穿模 0、浮空中位數 ≤ 0.05 m、陷地 ≥ −0.05 m、腳滑比 ≤ 0.35、卡住 0、推擠 0）。
