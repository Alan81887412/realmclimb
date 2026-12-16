# T126　存檔與跨裝置一致性

基準為 main `1255bee`。使用本機中繼、假 Supabase、假 Google 登入與 Chromium 分開的瀏覽器環境。沒有讀寫正式玩家資料。

## 存檔範圍

| 資料 | 雲端 map1.ls 與讀回規則 | 驗證結果 |
|---|---|---|
| 技能與按鍵列 | `rc_grow`、`rc_hotbar_<cid>`。舊版漏掉按鍵列與 `rc_seen_<cid>` 的角色篩選。上傳、登入及重開改用同一規則 | 技能窗學重斬後重整，雲端與本機第一格都有重斬。舊角色的按鍵列與探索資料不再上傳。換帳號時舊快照夾帶的其他角色資料也不讀回 |
| 教學 | `rc_tut` 按 T37 在同帳號共用。讀取 v1 的 done、ready 時保留本版不認識的卡片 | #190 尚未在此基準。用它的 risk 格式驗證換帳號與重存，沒有測卡片顯示 |
| 背包、倒下與劍 | `rc_inv_<cid>` 含 gold、bag、ld（lastDeath）、swords、style | 舊檔沒有新欄位時為普通劍、無收藏、無錢袋及保護期。倒下後在第二台讀到錢袋和保護期 |
| 任務 | `rc_quest_act1_<cid>` | 任務 01 從第 0 步到第 1 步後立即重整，雲端與本機均為第 1 步 |
| 畫質 | `rc_qual`。登入處理完成後重讀，保留網址 q 的單次覆蓋 | 新裝置讀到 mid。離線改 low，另一台推進任務，重開後兩者都保留。從 high 換到另一帳號讀到 mid，空帳號不留原值 |
| 組隊 | 隊伍、邀請與回覆只走 presence。快照另排除 `rc_party` 和 `rc_party_*` | 兩人入隊後存檔，中繼有隊友，雲端和 localStorage 都沒有該隊伍 ID |

## 同時寫入

- 同瀏覽器由最後開啟的分頁接手。舊分頁原先只停雲端佇列，仍可能改到共用的本機資料。新分頁買劍後，在舊地圖觸發加金、加經驗、重設教學，確認新頁資料沒有變動。
- 跨裝置以最後確認的 `mp_common` 為共同版本。只在帳號、角色、版本吻合且能使用 `player_save_v` 時，才用雲端最新版本重試一次。兩端從同版出發，依序送出以穩定觸發過期拒絕。合併成功須重新載入，讓遊戲中的背包、技能等物件同步更新。
- 甲學重斬並放入第一格，乙買青鋼劍並裝備。合併保留兩邊，1,000 金扣掉倒下的 30 金及買劍的 20 金後剩 950 金。兩台接著一台買劍、一台撿錢袋，後送的進度暫停，雲端仍為 915 金與 30 金錢袋。
- 背包不拆分，技能與按鍵列也不能各取不同端的變更。任務與獎勵可能相依時拒絕自動合併。遊戲中發現衝突會嘗試在本機按 UID 備份分歧，提示重載雲端。開機分歧無法合併時沿用選擇流程。缺少版本 RPC 的後端沿用讀取比對，無法保證兩個請求同時寫入的原子性。
- 訪客轉綁定維持原 UID。取消綁定、已有角色、空帳號與登入衝突分別跑假登入測試。遵循 #180，登出先備份，下次開機再清除，連同本機同步基準一起清理。

## 重跑

在 map 目錄執行。瀏覽器測試沿用現有測試環境的 THREE、WS_PATH、Playwright 和 Chromium。

```sh
FAKE_SAVEV=1 python3 dev/test/mp/save_test.py
FAKE_SAVEV=0 python3 dev/test/mp/save_test.py /tmp/t126-legacy --light
FAKE_SAVEV=1 NO_RENDER=1 python3 dev/test/mp/party_test.py
python3 dev/test/mp/account_test.py
node dev/test/mp/cc_save_sim.mjs
node --test mp/*.test.mjs dev/game/*.test.mjs
python3 dev/test/smoke/smoke.py
python3 dev/combat/inject.py --check
python3 dev/build/stamp.py --check
```
