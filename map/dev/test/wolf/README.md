# 灰狼實機骨架驗收

從儲存庫根目錄執行，需 Python Playwright、Chromium、FFmpeg（含 libx264 和 drawtext）、繁體中文字型及 npm。只在本機啟動靜態伺服器，錄影使用 three.js r128，直接讀原始 GLTF、Meshopt 與 Meshy 片段。測試入口獨立於遊戲。

```sh
npm install --prefix /tmp/wolflab three@0.128.0
export THREE=/tmp/wolflab/node_modules/three
python3 map/dev/test/wolf/record.py blind
```

[奔跑盲測](../../out/wolf_blind.mp4) 每段 2.4 秒，先原速播放全部五段再以半速重播。每秒獨立取樣 60 格，雙視角共用同一個姿勢。先看原速下的重心與節奏，再看半速下落腳、抬腿與伸展。代號順序見 film.mjs，盲測前請勿揭露。

這是原始速度假設的對照組。參考以 10.1 m/s 前進，其餘都以 6.6 m/s 前進。依指定倍率播放，僅沿模型前向縮放各腳相對靜止位置的行程，以肩肘或髖膝雙節解回原骨架，不縮骨長。各組取整個週期的最低蒙皮取樣點定地高，刻意不套後續鎖腳，以免校正掩蓋差異。

## B　逐腳量測

沿用上面的 THREE 環境，執行 `python3 map/dev/test/wolf/record.py measure` 產生 [校正資料](../../out/wolf_support.json)。以相同比例 1.52 比較每週期 240 與 480 個相位，速度差超過 5% 即失敗。原始資料只有約 30 Hz，密集取樣檢查插值的穩定性，不能增加原片細節。

每腳取靜止最低點以上 4.5 cm 內的蒙皮點，逐格讀其加權骨骼矩陣，求該批點的中心及最低高度。以中心前後各約 1/60 秒的差分量後掃。找各腳最低高度以上 8 cm 內且向後掃的最長連續窗口，接合首尾。這是推定支撐期，包含碰地與離地過渡，8 cm 並非容許浮高。以四腳所有窗口樣本合併後的中位數估計前進速度，長窗口有較大權重。起點 start、長度 duty 是歸一化相位，p05、speed、p95 單位為 m/s，maxPitch 是腳趾前向仰角（度），drift、end 為以校正速度播放時掌心相對著地位置的最大與末格水平偏移（公尺），均為接觸修正前的原始數據。

| 片段 | 估計速度 m/s | 最差單腳最大偏移 cm |
|---|---:|---:|
| 走路02 | 1.674 | 15.98 |
| 走路01 | 1.742 | 16.43 |
| 小跑 | 2.924 | 7.83 |
| 奔跑 | 12.915 | 45.87 |

奔跑前左與後右的接觸速度尖峰很高，單腳中位數從 10.36 到 18.20 m/s。不存在一個可讓四腳同時穩定的純倍率。A 保留製作人指定的原始假設，後續改用實移與各腳接觸修正。mobstudio 對這四段讀校正檔，其他片段保留原估法。非循環跳躍、死亡和待機不以週期步速驅動。

## C　遊戲接線與回歸

- `node map/dev/test/wolf/timing.mjs` 檢查 30、60、90、120、144 Hz。timing.mjs 的 clock.advance 接受秒數與固定步回呼，回傳剩餘比例供渲染插值。單幀上限 0.25 秒。clipTime 以起始、命中、結束三點映射，crossed 在跨過事件時觸發一次。
- `new Motion(m,mobSweep)` 直接傳入使用 X、Y 的遊戲物件和既有掃掠函式。move 接收位移增量，advance 接收上格與本格的累積進度、總長、朝向與 dt，受阻後鎖止至 reset。cycle 只使用實移，不能和原本的 step、貼近、突進重複相加。一次位移只呼叫一次 cycle。
- 在模型位於原點、朝 +Z、靜止姿勢、縮放 1.52 時呼叫 `wolfPads(THREE,root,skin)`，把回傳值和 root 放入 rig，再建 `contacts(THREE,rig)`。每格先 restore、取樣動畫、設定世界位置及朝向，再 apply(clip,phase,stride,height,blend)。clip 是校正檔 clips 中的一筆，height(x,z) 回傳渲染世界的可站面高度，呼叫方需將座標轉回地圖及處理平台。碰撞後、繪圖前只做一次，此時不可再疊 mobSnap。切換、傳送或騰空前 reset，空中略過接地。此版本的骨鏈與高度基準限灰狼，宜限近景使用。
- `python3 map/dev/test/wolf/record.py verify` 檢查四段各兩週期，每週期 240 相位，奔跑步幅 72%，其餘 100%。支撐前後各 19% 是接觸與蹬離漸變段，中間權重 >0.999 為承重期。檢查所有相位穿地、承重時四腳蒙皮前後半掌平均連線仰角和趾骨仰角 ≤8°、離地 <1 cm、相對同次承重首格的水平偏移 <2 cm。走路02／01 最大掌面仰角 7.24°／7.34°，漂移 2.77／5.85 mm。這些是平地單片段測試，不代表過渡段或轉向結果。

## D　完整移動

`python3 map/dev/test/wolf/record.py check-move` 重播 600 格並驗證狀態與落腳，`python3 map/dev/test/wolf/record.py move` 輸出[雙視角影片](../../out/wolf_move.mp4)。原速 10 秒、半速 20 秒。兩個鏡頭維持初始觀察方向，以地格顯示轉向。

locomotion.mjs 的 gait 接收 r128、rig 與校正檔 clips。依碰撞實移選擇步態，切換時比對四腳相位，0.2 秒淡入。一般走路用走路02，update 的 combat 旗標改用走路01。小跑讀 map/c/wolf_combat.json 的 wolf_trot。奔跑採 B 的速度校正，在普通追擊與遠距追擊間連續調節步幅（70–80%），未把 A 的任一盲測組視為製作人定案。轉向有身體側傾。攝影棚直接讀 combat.js 的 mobFree、mobSweep 等函式，提供平地、無水與測試障礙查詢，不載入正式地圖。

實測最高 8.58 m/s，所有取樣無穿地。滿權重承重樣本的最大掌面仰角 7.26°、最大離地 6.94 mm、對目標落點最大水平殘差 2.82 mm。漸變時仍檢查穿地，尚未將混合中整段的滑動列為已通過。

## E　撲咬與飛撲

`python3 map/dev/test/wolf/record.py check-attack` 驗證位移、落空、穿地、阻擋和場景方向。`python3 map/dev/test/wolf/record.py attack` 重錄[四段對照](../../out/wolf_attacks.mp4)。橘圈是預定落點，立柱是目標位置，變亮表示測試判定命中。時間以出招為零，負值為預備。兩鏡頭共用同一套骨架與 120 Hz 位移。

| 原速起點 | 內容 | 實測 |
|---|---|---|
| 0 s | wolf_bite，豹撲擊02 | 0.34 秒走完 7.4 m，目標在 6.2 m，0.225 秒進入接觸判定 |
| 2.8 s | wolf_leap，三段跳躍 | 0.50 秒落於 6 m |
| 5.6 s | 同招遠距離 | 0.50 秒落於 10 m |
| 8.4 s | 目標側閃，飛撲落空 | 8 m 落地，再滑 0.717 m，收招延至 1.2 秒 |

11.2 秒起依序半速重播。豹撲擊02 的伸爪到第一次落掌約 0.48 秒，壓到撲咬的 0.34 秒，保留其餘收勢。三段跳躍依 0.50 秒設計，移除素材的縱向位移，避免兩次推進。兩招均另加雙節頸、頭及下顎旋轉。立柱不具阻擋力，接觸時間依範圍判定，並非牙尖碰撞。9 組阻擋另以牆、樹、途中進入路徑的 NPC 測試，並未登入實際關卡。

### 給正式地圖整合者

1. 在 prepModel 之後、舊 mixer 啟動之前，用 `wolfRig(THREE,g,{...meshClips,wolf_trot:combatClips.wolf_trot},g.children[0])` 一次建立 rig。新播放器接管該實例的 mixer、內層定位和接地，勿再同時執行舊播放與墊高。建議只對近景實例啟用，尚未驗證完整狼群的幀耗。
2. `pounce(THREE,rig,m,mobSweep)` 以 play(move,distance) 開始，move 傳入本體對應的 MOVES 資料。以 step(dt) 驅動無重複推進的固定時步，外部控制朝向並在遊戲判定命中時呼叫 contact()，第一次 landed 時判定完再呼叫 finish()。讀取 recovery 決定何時離開。這一版只處理兩種普通攻擊，狂暴預備縮短應由呼叫端傳入實際 wind。
3. 每次渲染執行 pose(heightAt)；預設按地圖 E(X,Y) 轉換到 (X−600,550−Y)，heightAt 的輸入是渲染世界 x、z，應映回可站面。攝影棚用 pose(flat,false)。中斷或結束呼叫 restore()，切回 gait 前重設步態。撲擊與追擊不可同時接管模型。此交付不變更遊戲入口與戰鬥原檔。
