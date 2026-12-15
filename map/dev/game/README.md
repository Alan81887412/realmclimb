# 試玩版輸入與選單

進入地圖後按 Esc 或點右下角 ☰。在「按鍵設定」點主鍵或副鍵，再按實體鍵或在提示框內點滑鼠左、中、右鍵。Esc 取消錄製。已有綁定的鍵會先列出交換結果，只有按「交換」才生效。清空主鍵時介面顯示副鍵。兩鍵都清空仍可用 ☰ 恢復預設。

- WASD 或方向鍵移動，左右 Shift 衝刺，左右 Alt 單按放開跳，空白閃避。跳與閃避不因進出戰鬥互換。
- 左鍵短按放開出普攻，按住達既有 CHARGE.hold 後送出重擊，放開結束蓄力。G 直接重擊。捕捉游標後，按住攻擊仍可轉向。
- 右鍵格擋，戰鬥中 Tab 或中鍵鎖定與解除，T 切換已鎖定的目標。1～8 對應當頁八格，反引號換組。A 組第七、八格為審判之劍、收割揮擊。B 組空格不施放。改鍵只變更格位的輸入，兩組共用。
- M 大地圖、F 互動、Q 任務、R 喝藥、I 背包、E 裝備、K 技能鍵位、Alt＋S 能力值。選單開啟會釋放輸入，世界繼續運作。畫質沿用地圖設定，音樂可調音量，音效沿用開關。
- localStorage 的 rc_input_v1 保存整份鍵位，rc_music_volume 保存音樂音量。儲存失敗時本次仍可使用。系統保留的組合鍵可能由瀏覽器或作業系統先攔截。
- 只有網址帶 `?dev` 或 `&dev` 時，未被玩家綁定的 T、O 才觸發開發功能。此模式非戰鬥時，仍對應原格的數字 1～3 會切換潮汐。

## 鏡頭與面板接線

點一下遊戲場景啟用 Pointer Lock，這一下不出招。面板開啟會釋放游標，關閉後嘗試恢復。瀏覽器拒絕自動捕捉時再點遊戲場景。創角、觸控及無法捕捉游標的環境保留拖曳。Esc 選單的靈敏度與反轉 Y 軸分別寫入 `rc_mouse_sensitivity`、`rc_mouse_invert`。V 切換人稱，每次進場預設第三人稱。

輸入層在 window 派發可取消的 `rc:open-char`、`rc:open-skills`、`rc:open-equip`、`rc:open-bag`、`rc:open-journal` 和 `rc:open-map`。接手的面板請同步呼叫 `event.preventDefault()`，並處理再次按鍵與 Esc 關閉。E 開當前裝備、I 開背包，兩者共用容器，靠各自的鍵位切換與關閉。K 開啟技能鍵位和 A／B 組技能名稱。背包與裝備沿用 `onModal` 回呼以同步游標。能力值面板有未確認配點時，放棄詢問與返回都保持游標可用，直到真正關閉並解除 `RC_MODAL` 後才重新捕捉。Alt＋字母用 `Alt+KeyS` 形式儲存。舊鍵表優先保留自訂與刻意清空的格子，受影響的預設先試原鍵，再分配空鍵。

動作識別字見 input.mjs 的 actions。isDown 讀持續狀態，justPressed 讀當格按下，地圖於幀末呼叫 endFrame。onPress 回呼收到動作名，onRelease 第二參數為是否因失焦、重設等取消。主副鍵同按只觸發一次，兩鍵都放開才釋放。input.bind 的位置為 0 或 1，傳 KeyboardEvent.code、Mouse0～Mouse2 或 null。收到 conflict 時先請玩家確認，再以第四參數 true 交換。input.restore() 還原預設。自動測試的 __dbg.keys 保留原始鍵名，獨立於玩家鍵位。

## 驗證

從專案根目錄執行。瀏覽器測試沿用 smoke.py 的 Chromium、Playwright 與本機腳本來源。

```sh
cd map
python3 dev/combat/inject.py
python3 dev/build/stamp.py --check
python3 dev/combat/inject.py --check
node --test dev/game/input.test.mjs
python3 -B dev/game/browser_test.py
python3 -B dev/test/smoke/smoke.py
python3 -B dev/test/smoke/smoke.py --female
```

browser_test.py 在正式地圖送實體輸入，檢查改鍵、衝突、跨頁標籤、重載、開發模式、輸入框、失焦、選單與戰鬥事件。smoke.py 另走既有虛擬按鍵與戰鬥驗收路徑。
