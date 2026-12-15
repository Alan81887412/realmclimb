# 試玩版輸入與選單

進入地圖後按 Esc 或點右下角 ☰。在「按鍵設定」點主鍵或副鍵，再按實體鍵或在提示框內點滑鼠左、中、右鍵。Esc 取消錄製。已有綁定的鍵會先列出交換結果，只有按「交換」才生效。清空主鍵時介面顯示副鍵。兩鍵都清空仍可用 ☰ 恢復預設。

- WASD 或方向鍵移動，左右 Shift 衝刺，左右 Alt 跳，空白閃避。跳與閃避不因進出戰鬥互換。
- 左鍵短按放開出普攻，按住達既有 CHARGE.hold 後送出重擊，放開結束蓄力。F 直接送出重擊，保留接技。探索時若在蓄力前拖動滑鼠超過 5 像素，取消這次點按，方便轉鏡頭。
- 右鍵格擋，戰鬥中 Tab 或中鍵鎖定與解除，R 切換已鎖定的目標。1～8 對應當頁八格，反引號換組。A 組第七、八格為審判之劍、收割揮擊。B 組空格不施放。改鍵只變更格位的輸入，兩組共用。
- M 地圖，E 互動，J 發出任務日誌事件。選單開啟會釋放輸入，世界繼續運作。畫質沿用地圖設定，音樂可調音量，音效沿用開關。
- localStorage 的 rc_input_v1 保存整份鍵位，rc_music_volume 保存音樂音量。儲存失敗時本次仍可使用。系統保留的組合鍵可能由瀏覽器或作業系統先攔截。
- 只有網址帶 `?dev` 或 `&dev` 時，未被玩家綁定的 T、O 才觸發開發功能。此模式非戰鬥時，仍對應原格的數字 1～3 會切換潮汐。

## T33 與其他模組

從 map/index.html 使用同一份模組。setupControls 已安裝事件，不要重複掛載。以下假設任務模組提供 openJournal、interactNearby 與提示按鈕。

```js
const { input } = await import('./dev/game/input.mjs')
const unjournal = input.onPress('journal', openJournal)
const unuse = input.onPress('interact', interactNearby)
function updateHint() {
  hint.textContent = input.label('journal') + ' 任務日誌'
}
updateHint()
const unhint = input.onChange(updateHint)
```

E 目前也會呼叫 useRope。若 NPC 與攀繩可同時互動，請在 setupControls 的同一個 interact 回呼依優先順序選一個，避免一次觸發兩者。移除面板時呼叫上例三個取消訂閱函式。輸入框、可編輯文字、下拉選單聚焦時不處理遊戲按鍵。

動作識別字見 input.mjs 的 actions。isDown 讀持續狀態，justPressed 讀當格按下，地圖於幀末呼叫 endFrame。onPress 回呼收到動作名，onRelease 第二參數為是否因失焦、重設等取消。主副鍵同按只觸發一次，兩鍵都放開才釋放。input.bind 的位置為 0 或 1，傳 KeyboardEvent.code、Mouse0～Mouse2 或 null。收到 conflict 時先請玩家確認，再以第四參數 true 交換。input.restore() 還原預設。自動測試的 __dbg.keys 保留原始鍵名，獨立於玩家鍵位。

## 驗證

從專案根目錄執行。瀏覽器測試沿用 smoke.py 的 Chromium、Playwright 與本機腳本來源。

```sh
cd map
python3 dev/combat/inject.py
python3 dev/combat/inject.py --check
node --test dev/game/input.test.mjs
python3 -B dev/game/browser_test.py
python3 -B dev/test/smoke/smoke.py
python3 -B dev/test/smoke/smoke.py --female
```

browser_test.py 在正式地圖送實體輸入，檢查改鍵、衝突、跨頁標籤、重載、開發模式、輸入框、失焦、選單與戰鬥事件。smoke.py 另走既有虛擬按鍵與戰鬥驗收路徑。
