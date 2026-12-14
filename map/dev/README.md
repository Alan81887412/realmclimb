# map/dev：地圖測試區的原始程式與工具

地圖測試區（map/index.html）是單一檔案。這個資料夾放產生它的原始程式、測試工具和紀錄，供審查與備份。**遊戲執行時不會載入這裡的任何檔案。**

## 結構
| 資料夾 | 內容 |
|---|---|
| combat/combat.js | 戰鬥與生物行為的原始程式：主角招式、格擋、閃避、技能、灰狼與野豬 AI、野獸移動（mobMoveTo／mobAccel／locoAnim）、貼地與姿勢（mobPose）、腿擺幅（legAmp）、碰撞（mobFree／mobReach／mobUnstick／mobSep）。用 `MAP=../index.html python3 inject.py` 換進 index.html 的 `// ===== COMBAT BEGIN/END =====` 之間 |
| retarget/ | 動作轉接：把舊人形骨架的動作片段轉到創角身體（Ln = Cp⁻¹·Lo·Cb） |
| lab/ | 動作實驗室（離線烤生物動作片段）：gait.js 四足步態、actions.js 招式、human.js／humanclips.js 人形、各物種專用檔 |
| test/ | 無畫面瀏覽器測試：shot.mjs 載入地圖並逐格執行；roam.js 野獸穿模檢查；slide2.js 腳滑與主角被推；dbg.js 單隻逐格記錄；stride.js 片段步速；swchk*.js 劍與身體穿插 |
| build/ | 模型轉網頁格式、貼圖拆檔、烘焙低面數 |
| docs/ | 製作紀錄與決定 |

## 地圖程式重點（index.html）
- 座標：地圖 (X, Y, 高度 h) → three.js `E(X,Y,h) = (X−600, h, 550−Y)`。
- 碰撞：
  - `blocked(X,Y,y)` 查格子 COLS、可走平台 WALKERS、野獸（m.o）。
  - `walkTop` 取可站高度，`gridH` 取地形高度。
  - 野獸每秒呼叫一次 `mobUnstick`，卡在障礙物裡就挪到最近的空地。
- 生物：
  - `SPEC` 設定身長和遊走速度。
  - `stepMobs` 每格更新：100 m 內才算動作，170 m 外不畫。
  - `MOBCB`（在 combat.js）是戰鬥數值，照遊戲本體 js/core.js 的 MON。
- 規則：招式時間、傷害、範圍、速度等數值一律照遊戲本體（根目錄的遊戲程式）。地圖只做「看起來、聽起來、手感」。

## 執行測試
需要 node 和 puppeteer-core，Chrome 用 swiftshader。

```
PAGE=/gh/index.html OUT=/tmp/x EVAL="$(cat test/roam.js)" SHOTS='[]' node test/shot.mjs
```

shot.mjs 裡的 ROOT 和 three.js 路徑是我們工作區的路徑，在其他環境執行要先改。
