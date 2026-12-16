# T128 每幀 CPU 剖析

基準為 main `d37a55c`。每個場景每版兩輪、每輪 240 格，合併 480 格計算中位數與第 95 百分位（最近秩）。長任務與 GC 為兩輪合計，箭頭由修改前指向修改後。

| 場景 | 中位 ms | 中位變化 | P95 ms | 長任務 | GC 小型+大型 |
|---|---:|---:|---:|---:|---:|
| mid 西門 | 2.90 → 2.50 | -13.8% | 5.10 → 5.60 | 1 → 3 | 35+0 → 36+0 |
| mid 廣場 | 3.20 → 2.90 | -9.4% | 5.00 → 5.30 | 2 → 4 | 41+0 → 55+0 |
| mid 萊特岬 | 6.60 → 5.70 | -13.6% | 12.80 → 12.50 | 4 → 4 | 259+0 → 258+0 |
| high 西門 | 2.80 → 2.40 | -14.3% | 5.50 → 5.50 | 0 → 2 | 38+0 → 34+0 |
| high 廣場 | 3.50 → 2.80 | -20.0% | 9.90 → 5.40 | 6 → 3 | 31+2 → 28+1 |
| high 萊特岬 | 8.20 → 5.90 | -28.0% | 21.80 → 12.70 | 9 → 6 | 392+4 → 340+0 |

## 結果與限制

- 六組的中位耗時下降 9.4%～28.0%。high 廣場兩輪中位數為 3.55、3.40 ms，修改後 2.65、2.80 ms。high 萊特岬為 8.75、7.70 ms，修改後 6.10、5.60 ms。
- 長任務合計仍為 22 次。mid 西門、廣場的 P95 增加 0.50、0.30 ms，廣場 GC 由 41 增至 55 次。high 西門長任務由 0 增至 2 次。六組 GC 合計 802 → 752 次，大部分差異來自 high 萊特岬。這組測試沒有證明各場景的卡頓都減少。
- high 廣場和萊特岬原版第一輪 P95 分別為 20.50、31.30 ms，第二輪為 5.30、12.40 ms。兩處的合併 P95 降幅受第一輪高值影響。兩輪測試適合找熱點，不能據此預測玩家端的尾延遲。
- 下一步可量小地圖量字引發的同步版面計算。修改後城內 measureText 仍占約 19%～27% 自身樣本。若要快取字寬，需驗證網頁字型載入、替換及大地圖切回後的排版。

## 怎麼讀

- Chromium 156、960×540、Three.js r128、本機 `?go&mp=0`。固定亂數種子與潮汐時鐘，關閉多人、外部字型及登入。每版依序測 mid、high。整體次序為原版、修改版、修改版、原版，每輪重開瀏覽器。
- 西門 (471,243) 朝 99°，城內廣場 (578,234) 朝 210°，兩處原地待機。萊特岬 (578,361) 朝 78°，使用 smoke 的三狼圍攻與前三招佇列，讓遊戲判定追擊和命中。每輪確認 240 格均在交戰且玩家存活。
- 等 NPC、生物、場景、HQ 和載入佇列完成。每站先暖身 112 格並等近模，固定步長 1/30 秒。以 MessageChannel 一格一個任務呼叫 `__dbg.frame()`，保留動畫、碰撞、AI、場景管理、DOM 與小地圖。略過 `renderer.render` 和 `renderer.initTexture`。耗時採 performance.now()，含同步版面計算、GC 和被排程暫停的時間，無法直接換算 GPU 裝置實際 FPS。
- 長任務由 PerformanceObserver 的 longtask 記錄（50 ms 門檻），包含取樣期間同一頁的其他主執行緒工作。GC 按 Chrome Trace 的 MinorGC、MajorGC 完整事件統計，取樣前的手動回收排除在外。取樣器及共用執行環境會影響耗時，請同時看兩輪差異。
- 熱點以 CDP Profiler 250 µs 間隔取樣，合併兩輪，僅保留遊戲 `frame` 呼叫樹。表中是該函式自身樣本占比，不重算子呼叫。原生呼叫沒有來源行，λ 表示匿名函式。占比上升也可能是其他函式變快。

## 修改與取捨

1. 原版城內 `drawMinimap` 熱點集中在每格設定字型。改在切回小地圖時設定，保留地名量字和所有動態圖示的每格更新。NPC 同名統計移到初始化。HUD、互動提示、名牌顯示狀態只在內容改變時寫入。瀏覽器仍可能在 measureText 或任務標記繪製時同步更新版面。
2. `fogCull` 只算包圍球中心的視圖深度，深度超過 560 m 才算縮放後半徑。保留每格最新世界矩陣、候選與圖層規則。
3. `walkTop` 用 512 個可重用槽位保存 8×8 m 格子附近的板面和廣場清單。槽位碰撞就重選，追加板面及拆觀測台會失效。原座標、坡度、碰撞網格與高度門檻照算。若日後原地移動板面或廣場，需一併清空候選清單。
4. 掌墊按原權重順序做骨骼仿射轉換，省去逐權重複製臨時向量。全身蒙皮採整數矩陣索引。沒有刪減頂點、鎖腳取樣、動作更新、碰撞或輸入次數。

## 一致性檢查

- mid 實機頁面比較原版高度函式，50,000 個全圖散點加上 244 片板面的邊界、端點與容差，60,980 次結果相同。實際使用 512 個候選槽位。
- 六個位置、各八個視角，144,600 次霧距判定與完整矩陣運算相同。48 張小地圖與原版畫法逐像素一致，含大地圖切回。另驗證相同提示保留按鍵節點、切換「查看潮況」及離開隱藏。
- 狼、野豬、猞猁每個片段抽五個姿勢，累計 157,290 次掌墊頂點與 170 次全身離地量，結果跟原公式完全相同。未做整個 WebGL 畫面的逐像素比對。

## 分輪資訊

每欄依序為中位 ms / P95 ms / 長任務 / GC 總次數。

| 場景 | 前 1 | 前 2 | 後 1 | 後 2 |
|---|---|---|---|---|
| mid 西門 | 2.70 / 4.90 / 1 / 17 | 3.20 / 5.20 / 0 / 18 | 2.40 / 7.00 / 3 / 17 | 2.60 / 4.90 / 0 / 19 |
| mid 廣場 | 3.00 / 4.80 / 1 / 27 | 3.35 / 5.30 / 1 / 14 | 2.70 / 6.90 / 4 / 27 | 3.10 / 4.60 / 0 / 28 |
| mid 萊特岬 | 6.75 / 13.30 / 3 / 95 | 6.30 / 12.70 / 1 / 164 | 5.20 / 13.60 / 4 / 87 | 6.00 / 11.30 / 0 / 171 |
| high 西門 | 2.70 / 5.70 / 0 / 19 | 2.90 / 5.10 / 0 / 19 | 2.65 / 7.50 / 2 / 17 | 2.30 / 4.10 / 0 / 17 |
| high 廣場 | 3.55 / 20.50 / 6 / 17 | 3.40 / 5.30 / 0 / 16 | 2.65 / 5.40 / 3 / 14 | 2.80 / 5.20 / 0 / 15 |
| high 萊特岬 | 8.75 / 31.30 / 8 / 202 | 7.70 / 12.40 / 1 / 194 | 6.10 / 13.60 / 2 / 171 | 5.60 / 12.00 / 4 / 169 |

## 重現

從 map/ 執行，依賴同 dev/test/smoke/smoke.py，需本機保有基準提交。每個輸出目錄有六份 Chrome DevTools 可匯入的 .cpuprofile，以及逐格計時、長任務與前 15 名的 JSON。

```bash
python -B dev/test/perf/cpu.py /tmp/before1 --before
python -B dev/test/perf/cpu.py /tmp/after1
python -B dev/test/perf/cpu.py /tmp/after2
python -B dev/test/perf/cpu.py /tmp/before2 --before
python -B dev/test/perf/cpu_check.py
(cd .. && node map/dev/test/perf/cpu_pads.mjs)
```

## 各場景前 15 名

### mid 西門（471, 243）

| 名次 | 修改前（3861 樣本） | 修改後（3438 樣本） |
|---:|---|---|
| 1 | `drawMinimap@index.html:5661` 25.17% | `measureText@原生` 20.91% |
| 2 | `fogCull@index.html:4150` 11.47% | `fogCull@index.html:4190` 11.02% |
| 3 | `updLabels@index.html:1517` 4.01% | `update@detail.mjs:148` 6.49% |
| 4 | `walkTop@index.html:743` 3.89% | `frame@index.html:6149` 4.13% |
| 5 | `step@index.html:5375` 3.83% | `step@index.html:5434` 2.33% |
| 6 | `frame@index.html:6084` 3.68% | `setFromRotationMatrix@three.min.js:6` 1.77% |
| 7 | `update@detail.mjs:148` 3.24% | `slerpFlat@three.min.js:6` 1.75% |
| 8 | `applyMatrix4@three.min.js:6` 2.85% | `stepMobs@index.html:3986` 1.72% |
| 9 | `submit@detail.mjs:137` 1.94% | `drawImage@原生` 1.66% |
| 10 | `evaluate@three.min.js:6` 1.89% | `updateMatrixWorld@three.min.js:6` 1.63% |
| 11 | `stepMobs@index.html:3946` 1.81% | `updLabels@index.html:1557` 1.63% |
| 12 | `slerpFlat@three.min.js:6` 1.55% | `submit@detail.mjs:137` 1.60% |
| 13 | `mobFree@index.html:2750` 1.42% | `mobFree@index.html:2790` 1.48% |
| 14 | `updateMatrixWorld@three.min.js:6` 1.35% | `drawMinimap@index.html:5723` 1.45% |
| 15 | `drawImage@原生` 1.27% | `evaluate@three.min.js:6` 1.34% |

### mid 廣場（578, 234）

| 名次 | 修改前（3956 樣本） | 修改後（4155 樣本） |
|---:|---|---|
| 1 | `drawMinimap@index.html:5661` 27.07% | `measureText@原生` 27.48% |
| 2 | `applyMatrix4@three.min.js:6` 11.30% | `fogCull@index.html:4190` 12.66% |
| 3 | `fogCull@index.html:4150` 5.38% | `update@detail.mjs:148` 4.60% |
| 4 | `step@index.html:5375` 4.40% | `frame@index.html:6149` 3.18% |
| 5 | `updLabels@index.html:1517` 4.37% | `slerpFlat@three.min.js:6` 2.74% |
| 6 | `walkTop@index.html:743` 3.11% | `evaluate@three.min.js:6` 2.36% |
| 7 | `update@detail.mjs:148` 2.91% | `updLabels@index.html:1557` 2.21% |
| 8 | `slerpFlat@three.min.js:6` 2.50% | `drawImage@原生` 2.12% |
| 9 | `frame@index.html:6084` 2.20% | `submit@detail.mjs:137` 1.71% |
| 10 | `drawImage@原生` 2.00% | `setFromRotationMatrix@three.min.js:6` 1.68% |
| 11 | `evaluate@three.min.js:6` 1.97% | `step@index.html:5434` 1.64% |
| 12 | `submit@detail.mjs:137` 1.92% | `clip@原生` 1.35% |
| 13 | `clip@原生` 1.77% | `updateMatrixWorld@three.min.js:6` 1.32% |
| 14 | `save@原生` 1.54% | `save@原生` 1.28% |
| 15 | `setFromRotationMatrix@three.min.js:6` 1.52% | `drawMinimap@index.html:5723` 1.16% |

### mid 萊特岬（578, 361）

| 名次 | 修改前（8724 樣本） | 修改後（7766 樣本） |
|---:|---|---|
| 1 | `gap@mob_surface.mjs:36` 13.93% | `gap@mob_surface.mjs:36` 11.27% |
| 2 | `drawMinimap@index.html:5661` 11.49% | `vertex@contacts.mjs:21` 8.67% |
| 3 | `applyMatrix4@three.min.js:6` 9.58% | `mmQuest@index.html:5793` 6.71% |
| 4 | `walkTop@index.html:743` 7.12% | `fogCull@index.html:4190` 6.64% |
| 5 | `measure@contacts.mjs:159` 2.27% | `walkTop@index.html:768` 5.03% |
| 6 | `fogCull@index.html:4150` 2.24% | `λ@mob_surface.mjs:65` 3.32% |
| 7 | `λ@mob_surface.mjs:64` 2.14% | `updateWorldMatrix@three.min.js:6` 2.78% |
| 8 | `updateWorldMatrix@three.min.js:6` 2.05% | `r.ha.r.ha@index.html:1748` 2.46% |
| 9 | `copy@three.min.js:6` 1.82% | `measure@contacts.mjs:160` 2.37% |
| 10 | `r.ha.r.ha@index.html:1708` 1.78% | `update@detail.mjs:148` 2.12% |
| 11 | `step@index.html:5375` 1.71% | `multiplyMatrices@three.min.js:6` 1.88% |
| 12 | `updLabels@index.html:1517` 1.70% | `frame@index.html:6149` 1.78% |
| 13 | `addScaledVector@three.min.js:6` 1.59% | `updateMatrixWorld@three.min.js:6` 1.64% |
| 14 | `vertex@contacts.mjs:22` 1.48% | `WOLFMOD.R.settle.r.floor.r.floor@index.html:1743` 1.58% |
| 15 | `updateMatrixWorld@three.min.js:6` 1.44% | `L@index.html:284` 1.48% |

### high 西門（471, 243）

| 名次 | 修改前（3811 樣本） | 修改後（3614 樣本） |
|---:|---|---|
| 1 | `drawMinimap@index.html:5661` 22.59% | `measureText@原生` 18.76% |
| 2 | `fogCull@index.html:4150` 12.49% | `fogCull@index.html:4190` 11.84% |
| 3 | `update@detail.mjs:148` 4.91% | `update@detail.mjs:148` 5.15% |
| 4 | `walkTop@index.html:743` 4.41% | `frame@index.html:6149` 4.68% |
| 5 | `updLabels@index.html:1517` 3.83% | `submit@detail.mjs:137` 3.43% |
| 6 | `frame@index.html:6084` 3.62% | `step@index.html:5434` 1.91% |
| 7 | `step@index.html:5375` 3.36% | `drawImage@原生` 1.91% |
| 8 | `applyMatrix4@three.min.js:6` 2.55% | `stepMobs@index.html:3986` 1.91% |
| 9 | `submit@detail.mjs:137` 1.94% | `mobFree@index.html:2790` 1.83% |
| 10 | `stepMobs@index.html:3946` 1.81% | `updateMatrixWorld@three.min.js:6` 1.77% |
| 11 | `slerpFlat@three.min.js:6` 1.55% | `updLabels@index.html:1557` 1.74% |
| 12 | `mobFree@index.html:2750` 1.55% | `evaluate@three.min.js:6` 1.72% |
| 13 | `updateMatrixWorld@three.min.js:6` 1.42% | `setFromRotationMatrix@three.min.js:6` 1.44% |
| 14 | `drawImage@原生` 1.31% | `slerpFlat@three.min.js:6` 1.44% |
| 15 | `evaluate@three.min.js:6` 1.26% | `drawMinimap@index.html:5723` 1.36% |

### high 廣場（578, 234）

| 名次 | 修改前（5263 樣本） | 修改後（3669 樣本） |
|---:|---|---|
| 1 | `drawMinimap@index.html:5661` 23.85% | `measureText@原生` 26.00% |
| 2 | `applyMatrix4@three.min.js:6` 10.87% | `fogCull@index.html:4190` 13.19% |
| 3 | `fogCull@index.html:4150` 5.42% | `update@detail.mjs:148` 4.61% |
| 4 | `step@index.html:5375` 4.64% | `slerpFlat@three.min.js:6` 3.24% |
| 5 | `update@detail.mjs:148` 4.12% | `submit@detail.mjs:137` 2.92% |
| 6 | `walkTop@index.html:743` 3.84% | `frame@index.html:6149` 2.89% |
| 7 | `updLabels@index.html:1517` 3.82% | `evaluate@three.min.js:6` 2.53% |
| 8 | `frame@index.html:6084` 2.96% | `setFromRotationMatrix@three.min.js:6` 2.18% |
| 9 | `slerpFlat@three.min.js:6` 2.76% | `updLabels@index.html:1557` 1.99% |
| 10 | `submit@detail.mjs:137` 2.15% | `clip@原生` 1.94% |
| 11 | `evaluate@three.min.js:6` 2.05% | `drawImage@原生` 1.77% |
| 12 | `drawImage@原生` 1.79% | `step@index.html:5434` 1.69% |
| 13 | `updateMatrixWorld@three.min.js:6` 1.58% | `drawMinimap@index.html:5723` 1.53% |
| 14 | `setFromRotationMatrix@three.min.js:6` 1.52% | `updateMatrixWorld@three.min.js:6` 1.50% |
| 15 | `clip@原生` 1.44% | `stepMobs@index.html:3986` 1.31% |

### high 萊特岬（578, 361）

| 名次 | 修改前（9815 樣本） | 修改後（7667 樣本） |
|---:|---|---|
| 1 | `gap@mob_surface.mjs:36` 14.44% | `gap@mob_surface.mjs:36` 10.28% |
| 2 | `drawMinimap@index.html:5661` 11.42% | `vertex@contacts.mjs:21` 7.50% |
| 3 | `applyMatrix4@three.min.js:6` 10.01% | `fogCull@index.html:4190` 7.30% |
| 4 | `walkTop@index.html:743` 6.90% | `mmQuest@index.html:5793` 5.60% |
| 5 | `copy@three.min.js:6` 2.72% | `walkTop@index.html:768` 4.93% |
| 6 | `fogCull@index.html:4150` 2.52% | `measure@contacts.mjs:160` 3.05% |
| 7 | `λ@mob_surface.mjs:64` 2.22% | `update@detail.mjs:148` 3.05% |
| 8 | `measure@contacts.mjs:159` 1.98% | `λ@mob_surface.mjs:65` 2.84% |
| 9 | `update@detail.mjs:148` 1.91% | `updateWorldMatrix@three.min.js:6` 2.71% |
| 10 | `r.ha.r.ha@index.html:1708` 1.78% | `r.ha.r.ha@index.html:1748` 2.61% |
| 11 | `updateWorldMatrix@three.min.js:6` 1.75% | `multiplyMatrices@three.min.js:6` 1.79% |
| 12 | `vertex@contacts.mjs:22` 1.72% | `frame@index.html:6149` 1.59% |
| 13 | `frame@index.html:6084` 1.48% | `updateMatrixWorld@three.min.js:6` 1.54% |
| 14 | `multiplyMatrices@three.min.js:6` 1.47% | `WOLFMOD.R.settle.r.floor.r.floor@index.html:1743` 1.33% |
| 15 | `updateMatrixWorld@three.min.js:6` 1.46% | `slerpFlat@three.min.js:6` 1.28% |
