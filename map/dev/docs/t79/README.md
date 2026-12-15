# 登界 · 戶外光影與視距

建議預設 **A 暖調手繪**。城內看營火周圍的接地暗部，橋邊看水面、岸線與遠山，野外看枯樹左後方的灌木帶，碼頭看木紋與對岸樹冠。點圖可看 1366 × 768 原檔。

| 鏡位 | 原版 | A 暖調手繪 | B 柔光寫實 | C 鮮明高對比 |
|---|---|---|---|---|
| 城內廣場 | [![城內廣場 before](plaza-before.jpg)](plaza-before.jpg) | [![城內廣場 a](plaza-a.jpg)](plaza-a.jpg) | [![城內廣場 b](plaza-b.jpg)](plaza-b.jpg) | [![城內廣場 c](plaza-c.jpg)](plaza-c.jpg) |
| 往舊郵筒的橋 | [![往舊郵筒的橋 before](bridge-before.jpg)](bridge-before.jpg) | [![往舊郵筒的橋 a](bridge-a.jpg)](bridge-a.jpg) | [![往舊郵筒的橋 b](bridge-b.jpg)](bridge-b.jpg) | [![往舊郵筒的橋 c](bridge-c.jpg)](bridge-c.jpg) |
| 野外灌木區 | [![野外灌木區 before](meadow-before.jpg)](meadow-before.jpg) | [![野外灌木區 a](meadow-a.jpg)](meadow-a.jpg) | [![野外灌木區 b](meadow-b.jpg)](meadow-b.jpg) | [![野外灌木區 c](meadow-c.jpg)](meadow-c.jpg) |
| 碼頭 | [![碼頭 before](dock-before.jpg)](dock-before.jpg) | [![碼頭 a](dock-a.jpg)](dock-a.jpg) | [![碼頭 b](dock-b.jpg)](dock-b.jpg) | [![碼頭 c](dock-c.jpg)](dock-c.jpg) |

開遊戲時用 `?q=high`、`?q=high&look=b`、`?q=high&look=c` 切換。低畫質保留原版光色。畫面中的提示、角色動作、潮汐和風會隨時間稍有不同。

## 效能

`5da7e02` → `89ddda7`，含主畫面與陰影。使用 Chromium、Three.js r128、ANGLE Mesa llvmpipe 軟體渲染。數據用於比較固定場景負載，無法推估一般獨顯是否能在 16.7 ms 內完成一幀。

| 場景 | 繪製次數 | 三角形 | 變化 | 每幀 ms |
|---|---:|---:|---:|---:|
| 城內廣場 | 353 → 365 | 5,157,747 → 4,666,006 | -9.5% | 1014.8 → 1105.4 |
| 往舊郵筒的橋 | 189 → 203 | 2,519,692 → 1,860,246 | -26.2% | 592.3 → 608.2 |
| 野外灌木區 | 146 → 173 | 2,007,399 → 1,407,425 | -29.9% | 489.7 → 593.9 |
| 碼頭 | 250 → 265 | 5,180,123 → 4,456,928 | -14.0% | 1147.6 → 1113.3 |

使用 `dev/test/perf/audit.py` 的量測器，各版本分開執行。1366 × 768，DPR 1，high，關閉多人，固定模擬步長 1/30 秒，等附近精模載入完成，暖機 4 幀後取 6 幀中位數。每幀以 readPixels 讀回一個像素，包含 CPU、繪製與等待。短測不代表長時間走動的 P95。

| 鏡位 | X | Y | 偏航角 |
|---|---:|---:|---:|
| 廣場 | 560 | 236 | 210° |
| 橋 | 470 | 243 | −67.62° |
| 灌木 | 407 | 239 | −42° |
| 碼頭 | 635 | 224 | 70° |

四站相同俯角 0.19 rad、距離 6.5 m。圖集取自本作 SBn、HTn、FEn 三個植被模型，四向正交渲染，無外部素材。
