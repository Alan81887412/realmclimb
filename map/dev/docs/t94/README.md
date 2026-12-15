# T94　高畫質下的介面遮擋與文字對照

左圖為 5798358，右圖為 T94。點圖檢視原始尺寸。使用 Chromium、Mesa llvmpipe、DPR 1、q=high，三種介面色票均使用預設場景風格。使用本機 Fontsource 提供的霞鶩文楷、Cinzel 和 Macondo。每組固定同一格 3D 場景，只換 adventure.css，介面的限時通知可能有時間差。

| 情境 | 原版 | T94 |
|---|---|---|
| 西門・1366×768・暗金　金額、主角名牌與技能名稱 | [![gate 改前](gate-old.jpg)](gate-old.jpg) | [![gate 改後](gate-new.jpg)](gate-new.jpg) |
| 瑟琳・1366×768・暗金　近鏡對話提示讓開角色、B 組四字技能 | [![shop 改前](shop-old.jpg)](shop-old.jpg) | [![shop 改後](shop-new.jpg)](shop-new.jpg) |
| 瑟琳・960×540・暗金　聊天輸入框與技能列分開，小地圖放大鈕可辨識 | [![short 改前](short-old.jpg)](short-old.jpg) | [![short 改後](short-new.jpg)](short-new.jpg) |
| 萊特岬・1366×768・暗金　目標與任務通知分開 | [![lynx 改前](lynx-old.jpg)](lynx-old.jpg) | [![lynx 改後](lynx-new.jpg)](lynx-new.jpg) |
| 夜鉤猞・960×540・暗金　翻滾與治療提示完整換行 | [![guide 改前](guide-old.jpg)](guide-old.jpg) | [![guide 改後](guide-new.jpg)](guide-new.jpg) |
| 夜鉤猞・1920×1080・暗金　目標血條與技能鍵 | [![wide 改前](wide-old.jpg)](wide-old.jpg) | [![wide 改後](wide-new.jpg)](wide-new.jpg) |
| 碼頭・1366×768・深林　亮水面、木板上的文字對比 | [![dock 改前](dock-old.jpg)](dock-old.jpg) | [![dock 改後](dock-new.jpg)](dock-new.jpg) |
| 梅朵原・1366×768・玻璃　仰視天空時角色名牌與金幣對比 | [![sky 改前](sky-old.jpg)](sky-old.jpg) | [![sky 改後](sky-new.jpg)](sky-new.jpg) |

## 驗收方式

- 使用離線等級 5 角色，切換 A、B 技能組。聊天只在本機觸發 rc:chat，未送到中繼。
- 以遊戲既有接口叫出夜鉤猞並指定戰鬥目標。為測試通知同時出現的情況，另外觸發任務提示，長提示則將遊戲的翻滾與治療原文放入現有提示框。
- 960×540 時，對話提示從 x=393、y=304 移至 x=548、y=386。小地圖放大鈕由約 26×14 變成 44×23 CSS 像素。未變更放大地圖與點擊換算。
- 在 921×540、960×540、1000×650、1001×611、1024×610、1040×768、1100×620、1199×720、1200×640、1280×720、1366×768、1920×1080 量測 HUD、長提示、目標、任務通知、追蹤卡、小地圖、潮汐、技能列和聊天區外框。這組測試中可見外框未重疊。
- 本輪只調整畫面上的介面。未修改三維模型、LOD、招式時序與碰撞。T91 迷斯林密集樹群的獨顯幀率仍需實機確認。
