# 登界｜第二輪介面對照

1366 × 768，`q=high`，同一個廣場機位、同一份離線 Lv.5 示範存檔。A 版左欄取自 `b7bc3da`。點圖可放大，入城提示、潮汐倒數與火焰依拍攝時間略有不同。

| 畫面 | A 暗金鍛鐵・改前 | A 暗金鍛鐵・改後 |
|---|---|---|
| 小地圖、任務追蹤、技能列 | [![原遊戲畫面](before-hud.jpg)](before-hud.jpg) | [![新遊戲畫面](after-hud.jpg)](after-hud.jpg) |
| 任務日誌 | [![原日誌](before-journal.jpg)](before-journal.jpg) | [![新日誌](after-journal.jpg)](after-journal.jpg) |
| 能力值 | [![原能力值](before-stats.jpg)](before-stats.jpg) | [![新能力值](after-stats.jpg)](after-stats.jpg) |

| [B 深林皮革](ui-b.jpg) | [C 清透玻璃](ui-c.jpg) |
|---|---|
| [![深林皮革三畫面](ui-b.jpg)](ui-b.jpg) | [![清透玻璃三畫面](ui-c.jpg)](ui-c.jpg) |

## 檢視重點

- 小地圖的方向刻度在圓周外，北向與放大鈕各自留出空間。大地圖保留原手繪圖與座標換算。
- 追蹤欄依序顯示主線編號、任務名、目標和距離。按鍵提示跟隨綁定，整張卡仍可點擊。
- 日誌將章節進度和目標詳情並排。未開放章節附鎖，當前任務有金框。窄螢幕先讀當前任務。
- 能力值左欄分配點數，右欄同步預覽戰鬥數值。試加力量可同時看到近戰傷害變化，仍須按確認才生效。
- 技能列分開顯示快捷鍵、圖示、技能名或解鎖等級，保留冷卻扇形、魔力不足變暗與換組操作。

## 介面參考

- 《魔獸世界》公開介面原始碼鏡像的[小地圖](https://github.com/Gethe/wow-ui-source/blob/live/Interface/AddOns/Blizzard_Minimap/Mainline/Minimap.xml)、[追蹤欄](https://github.com/Gethe/wow-ui-source/blob/live/Interface/AddOns/Blizzard_ObjectiveTracker/Blizzard_QuestObjectiveTracker.xml)與[動作按鈕](https://github.com/Gethe/wow-ui-source/blob/live/Interface/AddOns/Blizzard_ActionBar/Mainline/ActionButtonTemplate.xml)，參考方位與操作區分離、地點圖示緊鄰文字、快捷鍵疊在技能圖上。
- 《Final Fantasy XIV》社群介面 [DelvUI](https://github.com/DelvUI/DelvUI/blob/main/DelvUI/Interface/GeneralElements/UnitFrameHud.cs)，參考圖示、狀態文字和數值各自定位，讓數字變化時仍看得出屬性、效果與來源的對應。

新裝飾與屬性圖示使用自繪向量，技能圖沿用登界既有圖集。截圖以 Chromium、SwiftShader 拍攝，霞鶩文楷、Cinzel、Macondo 由本機 Fontsource 提供。
