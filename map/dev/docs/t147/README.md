# T147　第一幕事件音效試聽

[播放或下載 28 秒 MP3](preview.mp3) · [事件對照表](../../game/cues.mjs) · [原音效庫與 credits](../../../../assets/audio/audio-index.json)

試聽檔依序呼叫遊戲的 `createAudio().play()`，用 Chromium 離線 Web Audio 錄下含總線限幅的輸出，保留相對音量。不含背景音樂、打中敵人的額外打擊音或操作介面的其他按鍵聲。每兩秒換一項，漲潮留四秒。

|時間|事件與鍵名|檔名與片段|選用原因|最短間隔 ms|真峰值 dBTP|
|---|---|---|---|---:|---:|
|00:00|突進斬 `dashSlash`|sfx-0ad-core.mp3 · swing-pole ① ＋ sfx-kenney.mp3 · blade-draw ①|長兵器破風後 35 ms 補金屬刃聲，和普通重揮分開。收斬時響，命中另有打擊音。|180|−11.0|
|00:02|傳送卷軸 `scroll`|sfx-kenney.mp3 · page ② ＋ sfx-0ad-extra.mp3 · arrow-fly ③|先紙頁、後掠過的風。成功扣卷才播，不再借用完美閃避。|800|−11.6|
|00:04|天賦球學技能 `talent`|sfx-kenney.mp3 · ui-confirm × 2|第二音延遲 140 ms，升到 1.5 倍頻率，短句和角色升級分開。|350|−16.9|
|00:06|收到組隊邀請 `partyInvite`|sfx-06.mp3 · invite-k|短提示專留給來邀，不跟著邀請卡倒數重播。|1000|−19.3|
|00:08|等潮任務轉低潮 `lowTide`|sfx-kenney.mp3 · jingle-sting|短樂句提醒可讀碑，和任務接取區分。|2000|−15.6|
|00:10|潮水上漲 `risingTide`|amb-lap-wave.mp3 · 8.25–11.85 秒|取一波由遠而近的水聲，頭尾各淡化 380 ms。只在水位升高時響，初始化與退潮不響。|4000|−13.9|
|00:14|速效藥水 `qpot`|sfx-06.mp3 · drink-a ①|第一段加速到 1.38 倍，約 0.44 秒，對應立刻生效。|400|−12.7|
|00:16|治療藥水 `potion`|sfx-06.mp3 · drink-a ②|另一段降至 0.86 倍，約 0.70 秒，完成飲用才響。|600|−13.1|
|00:18|鍛造整備成功 `forge`|sfx-0ad-06.mp3 · forge-z ①|保留錘擊與金屬尾音，沿用鐵匠成功事件。|550|−7.4|
|00:20|撿回錢袋 `bagReturn`|sfx-kenney.mp3 · coin|金幣入袋有清楚的金屬顆粒感，略過一般掉落的布袋音。|300|−9.6|
|00:22|開面板 `panelOpen`|sfx-kenney.mp3 · ui-open ＋ ui-click|開啟音帶輕點擊，鍵盤和觸控共用。|120|−17.6|
|00:24|關面板 `panelClose`|sfx-kenney.mp3 · ui-close ＋ ui-click|收尾與開窗不同，點擊較輕，快速關閉也有回饋。|120|−18.6|
|00:26|主角倒下 `heroDown`|sfx-kenney.mp3 · jingle-fall|下行樂句標示本次戰鬥結束，不再使用野獸擊殺音。|2000|−16.4|

## 音量與換檔

沿用庫內 master 0.8、sfx 0.9、群組與片段修正、遊戲 12 聲部上限及總線軟限幅。主音與疊音共用事件間隔，不共用其他事件的冷卻。表中真峰值取自各段編碼前的 48 kHz 單聲道輸出，以 FFmpeg loudnorm 量測。整段 MP3 為 −29.9 LUFS、−7.8 dBTP。尚未取得《AI配樂與音效提示詞（12-17）》第三節原文，這是依現行庫暫定的混音，尚待核對指定值。

日後將新檔放在 `assets/audio/`，只需在 [cues.mjs](../../game/cues.mjs) 把對應的整列換掉。例如下列設定會直接播放完整單檔，不再混原有兩層。

```js
talent: { file: 'talent-v2.mp3', vol: .8, gap: .35 },
```

`g` 引用原索引的 sounds，`n` 從 0 開始，表中 ① 對應 0。單檔可選用 `offset`、`duration`、`fade`。時間一律用秒，`vol` 為線性倍率。換檔建議用新檔名避免舊快取，並照常執行 `python3 dev/build/stamp.py`。試聽檔是這一版的錄音，換檔不會自動更新。

## 複驗

- 在 map 目錄跑 `python3 dev/test/run_all.py --quick`。其中 [cues.test.mjs](../../game/cues.test.mjs) 核對檔案、片段、靜音、時間間隔、疊音與背包事件。
- 本機遊戲頁另以測試角色觸發所有事件，檢查實際送到播放器的鍵名。喝藥中斷、藥水冷卻、整備已達上限、來邀以外的組隊更新、重複倒下、倒地時碰到錢袋與再次走過已拾取的位置均不重播成功音。
- 開關背包、技能窗、能力窗、隊伍、日誌、設定及大地圖，確認點按不再多疊通用按鈕音。倒下框不觸發開窗音。低潮提醒沿用任務等潮條件，漲潮則不需要接任務。

## 試聽檔授權

僅剪輯、調速、混合倉庫現有檔案，未下載素材。Kenney（[kenney.nl](https://kenney.nl/)）的介面、RPG 與短樂句素材為 CC0 1.0。sfx-06.mp3 是庫內 Kenney 與萬獸原野團隊合成段落混合的 CC0 合輯，原索引未逐段標示作者。0 A.D. 素材 © [Wildfire Games](https://www.wildfiregames.com/)，包括 sfx-0ad-core.mp3、sfx-0ad-extra.mp3、sfx-0ad-06.mp3、amb-lap-wave.mp3。本次試聽混音依 [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) 提供。詳見 [原授權說明](../../../../assets/LICENSES.txt)。
