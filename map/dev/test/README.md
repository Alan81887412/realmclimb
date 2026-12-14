# 全生物物理測試

在獨立測試頁執行。測試會移動主角和生物、觸發戰鬥，結束後保留手動模式。重跑前請重新載入頁面。

## 執行

在專案根目錄執行下列指令。現有的 `shot.mjs` 需要它指定的 Chrome、Puppeteer、地圖目錄與 three.js r128 本機檔案，預設頁面是 `/v6/index.html`。請確認該頁面對應要測的版本。

```sh
OUT="$(mktemp -d)" SHOTS='[]' EVAL="$(cat map/dev/test/creatures.js)" node map/dev/test/shot.mjs
```

頁面會印出以 `scn CREATURES ` 開頭的完整 JSON。由於 `shot.mjs` 只保留每則訊息的前 300 字，可用下面的指令另外逐列印出完整結果。

```sh
OUT="$(mktemp -d)" SHOTS='[]' EVAL="(async () => {
  await $(cat map/dev/test/creatures.js)
  for (const row of window.__creatures) console.log('scn ROW ' + JSON.stringify(row))
})()" node map/dev/test/shot.mjs
```

若本機路徑不同，也可以在專案根目錄執行 `python3 -m http.server 8000 --bind 127.0.0.1`，用瀏覽器開啟 <http://127.0.0.1:8000/map/index.html?go&q=low>。等主角與場景載入後，在開發者工具主控台執行下列程式。頁面需要能載入 three.js 及其擴充套件。

```js
await import('./dev/test/creatures.js')
```

等到出現 `scn CREATURES` 再用 `console.table(window.__creatures)` 查看。若 5 分鐘內未載齊目前的 10 種生物，測試會列出缺少的物種並中止。

## 測試方式

依 `m.sp` 分組，每種取第一隻，分別從平地、斜坡、水邊與住宅旁開始遊走，各跑 300 格。灰狼與野豬另各叫出 3 隻圍攻 240 格。每格以 `manual(true)` 模式推進 1/30 秒，略過繪圖並更新受測骨架。圍攻後另留 150 格讓戰鬥狀態結束，這段不計分。測試沿用遊戲隨機遊走與攻擊，重跑時數字可能不同。

每種生物一列，合併該物種所有受測場景。距離單位為公尺。

| 欄位 | 計算方式 | 通過標準 |
| --- | --- | --- |
| `sp` | 物種代碼 | 應涵蓋所有已載入物種 |
| `clip` | 身體中線取中心、前後半距及全距共 5 點，以生物站立高度呼叫 `blocked` 並排除其他生物。任一點穿模，該隻該格計 1 次 | 0 |
| `height.median` | 每隻取最低的 4 個末端骨頭追蹤。各骨頭高度減去其下方的 `walkTop`，每格取最低值，再算中位數 | ≤ 0.05 |
| `height.min` | 上述最低值的全程最小值，負值代表陷地 | ≥ −0.05 |
| `height.max` | 上述最低值的全程最大值，包含跳躍 | 供排查 |
| `slip` | 每隻每個場景分腳求最低離地高度。前後兩格都低於該腳最低高度加 0.035，且身體有移動時，計算腳掌水平速度除以身體水平速度，取中位數 | ≤ 0.35，無樣本為 `null`，無法判定 |
| `stuck` | 連續行走或追擊 90 格，累計移動距離小於 0.1。連續重疊的卡住區間只算一次 | 0 |
| `push` | 圍攻時，當格未新增 `hurt` 紀錄的主角水平位移總和。受擊後延續到後續格的擊退也會計入，需搭配戰鬥紀錄判讀 | 0，未圍攻為 `null` |

骨頭位置是腳掌的近似值。若數字超標，請再對照模型與場景確認原因。
