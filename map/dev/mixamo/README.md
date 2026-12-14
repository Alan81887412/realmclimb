# Mixamo 劍盾動作 → 主角（工具，遊戲不載入）

Mixamo 原始 FBX 不放進專案：Adobe 授權只允許把動作內嵌在遊戲裡使用，不允許單獨散佈原始檔。下面的工具在 Claude 的工作區執行。

## 流程
1. `list.mjs`：列出每個 FBX 的長度與 Hips 位移。
   - 讀檔用的是 three.js FBXLoader 的修改副本：Mixamo 部分檔案的結尾區塊比預期長，在 `endOfContent()` 開頭加上「下一個節點的結束位置是 0 就當作檔案結束」。
2. `hero_rest.py`：取出舊測試身體（g/hero.json）每根骨頭的靜止世界旋轉、位置與父骨，存成 `hero_rest.json`。
3. `retarget.mjs`：Mixamo（X Bot T-pose）→ 舊測試身體空間。
   - 每根骨頭 `C = Wx_rest⁻¹ · Wo_rest`，每格目標世界旋轉 `Wt = Wx(t) · C`，再換成相對舊父骨的區域旋轉。
   - Hips 位置依髖高等比換算（FBX 單位 cm），扣掉頭尾連線（原地化）。
   - 輸出的片段一定要有 `uuid`：three.js 的 `clipAction` 用 uuid 快取，沒有 uuid 的片段會全部對到同一個動作。
   - 地圖載入時再用 `rtClip` 從舊測試身體轉到創角身體。
4. `impact.mjs`：用右手（踢擊用右腳）相對髖部的速度峰值找命中時刻、揮擊方向、髖部朝向。
5. `trim.mjs`：選片段、裁成「起手→命中→收招」，換成遊戲片段名，輸出 HCLIP（片段內命中時刻）。
   - 攻擊片段的髖部水平位置固定，往前衝交給遊戲的 step／lunge。
   - 直劈的腿和髖用待機架式。
6. `map/dev/test/video.mjs`：逐格錄影（固定相機跟拍），ffmpeg 合成新舊對照。

## 目前的對應
| 遊戲片段 | Mixamo | 裁切（秒） | 命中（片段內） |
|---|---|---|---|
| 1H_Melee_Attack_Slice_Diagonal | slash | 0.25–0.95 | 0.333 |
| 1H_Melee_Attack_Slice_Horizontal | attack (2) | 0.25–0.95 | 0.35 |
| 1H_Melee_Attack_Chop | attack（上半身）＋ idle (4)（腿） | 0.75–1.65 | 0.408 |
| 1H_Melee_Attack_Stab | attack (4) | 0.1–0.8 | 0.325 |
| Unarmed_Melee_Attack_Kick | kick | 0.05–0.95 | 0.317 |
| Sword_Idle | idle (4) | 全段 | — |
| Hit_Light／Hit_Heavy | impact／impact (2) | 全段 | — |

遊戲招式時間（例如輕攻擊 0.38 秒、命中 0.15 秒）照遊戲本體，所以 Mixamo 的起手會被加速約 2 倍。
