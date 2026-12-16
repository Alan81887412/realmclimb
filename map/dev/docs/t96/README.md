# T96｜夜鉤猞爪擊、地表與野外碰撞

基準 `ca59651`。以下「修後」含 [接線差異](wiring.patch)。依 AGENTS.md，遊戲入口及戰鬥原始碼的變更先以差異檔供 Claude 審查，測試在套入接線、注入並蓋章的副本進行。只合併模組不會啟動全身校正與避障。

## 同角度對照

[晨間導覽原圖 09](../morning/09-lynx.jpg) 沒有附攝影機或場景存檔。以下以相同山坡、石楠和爪擊預備第 0.31 秒重建，兩版共用固定攝影機。1920×1080、high，取 WebGL 場景，保留紅色預警。

| 情境 | 原版 | 含接線修正 |
|---|---|---|
| 爪擊預備 | [![爪擊修前](swipe-before.jpg)](swipe-before.jpg) | [![爪擊修後](swipe-after.jpg)](swipe-after.jpg) |
| 刻意把出生點放在石楠裡 | [![石楠修前](brush-before.jpg)](brush-before.jpg) | [![石楠修後](brush-after.jpg)](brush-after.jpg) |

主角 (579,361)，相機 yaw 0.86、pitch 0.28、距離 7。第一組野獸 (582.5,360)；第二組 (582.4,362.45)，啟動原有 mobUnstick 後，修正版移到 (582.974,361.064)，同朝向通過 mobFree。單張圖無法分辨灌木投影與真實交叉，第二組專門驗證後者。

## 原因與修正

- #141 將夜鉤猞長度由 1.35 改為 4.4 m。相對灰狼約 1.55 倍，對原始校正卻是 3.26 倍。舊解算仍把髖部壓到約 0.51 m，平地爪擊最深穿入 49.83 cm。拿掉預警也會發生。修正依模型實際包圍盒換算骨架、地形、錨點和步幅，跳高及戰鬥距離維持世界公尺。
- 舊受擊只量腳底，死亡更快取初期單格高度。新版在夜鉤猞、灰狼撲擊、三種動物單次動作上，依蒙皮全部頂點與地面三角形的最小垂直間隙校正。保留跑步、撲擊騰空。夜鉤猞可見時持續解算，死亡開始下沉時改隱藏模型，保留原重生時鐘。
- 舊五點中線沒涵蓋側腹，石楠等地被不在碰撞表，小散石也會漏掉。接線使用常駐植被格網、兩級散石的水平包絡及既有樹木碰撞，加寬左右探測，供移動、追擊繞障、轉身回退、出生解卡共用。保守外框可能繞得稍寬。未改玩家碰撞或戰鬥數值。

## 驗證

從儲存庫根目錄，在接線前先檢查適用性。只有在尚未套用差異的工作副本才需執行 git apply。

```sh
git apply --check map/dev/docs/t96/wiring.patch
git apply map/dev/docs/t96/wiring.patch
cd map
python3 dev/combat/inject.py
python3 dev/build/stamp.py
python3 dev/combat/inject.py --check
python3 dev/build/stamp.py --check
python3 -B dev/test/mob/clearance.py
python3 -B dev/test/smoke/smoke.py
```

Chromium，30 Hz。使用獨立的 Three r128 boneTransform 量每格全部頂點，表內為平地、26% 上斜與 27% 下斜（均含橫坡）的極值，單位 cm。負值表示穿地，最高間隙排除跑步及出擊段。野豬衝撞收勢保留原有短暫騰空。這是指定片段和坡面的抽測，未窮舉所有地形、插值或連線狀態。

| 物種 | 動作 | 原最低 | 原最高間隙 | 修後最低 | 修後最高間隙 |
|---|---|---:|---:|---:|---:|
| lynx | idle | -34.26 | -27.63 | 0.4 | 0.4 |
| lynx | walk | -41.9 | -30.83 | 0.4 | 0.4 |
| lynx | run | -53.88 | — | 2.28 | — |
| lynx | tiger_lunge | -36.98 | -14.95 | 0.4 | 0.4 |
| lynx | tiger_pounce | -41.46 | -22.25 | 0.4 | 0.4 |
| lynx | tiger_swipe | -51.45 | -26.41 | 0.4 | 0.4 |
| lynx | L_hitL | 0 | 31.19 | 0.4 | 0.4 |
| lynx | L_hitH | 0 | 31.16 | 0.4 | 0.4 |
| lynx | L_leopard_dead | -26.8 | 44.18 | 0.4 | 0.4 |
| wolf | idle | 0.3 | 0.3 | 0.3 | 0.3 |
| wolf | walk | 0.28 | 0.3 | 0.28 | 0.3 |
| wolf | run | 0.3 | — | 0.3 | — |
| wolf | wolf_bite | -25.32 | 14.84 | 0.4 | 0.4 |
| wolf | wolf_snap | 0 | 20.31 | 0.4 | 0.4 |
| wolf | wolf_leap | -34.31 | 0.3 | 0.4 | 0.4 |
| wolf | wolf_hit1 | 0 | 20.29 | 0.4 | 0.4 |
| wolf | wolf_hitHeavy | 0 | 20.28 | 0.4 | 0.4 |
| wolf | wolf_deathL | -5.01 | 4.88 | 0.4 | 0.4 |
| wolf | wolf_deathR | -5.01 | 5.18 | 0.4 | 0.4 |
| boar | idle | 0.3 | 0.3 | 0.3 | 0.3 |
| boar | walk | 0.3 | 0.3 | 0.3 | 0.3 |
| boar | run | 0.3 | — | 0.3 | — |
| boar | boar_charge | 0.3 | 4.93 | 0.3 | 4.93 |
| boar | boar_spin | 0.3 | 0.3 | 0.3 | 0.3 |
| boar | boar_kick | 0.3 | 0.3 | 0.3 | 0.3 |
| boar | boar_hit1 | -8.34 | 17.09 | 0.4 | 0.4 |
| boar | boar_hitHeavy | -8.51 | 17.03 | 0.4 | 0.4 |
| boar | boar_deathL | -10.08 | 3.61 | 0.4 | 0.4 |
| boar | boar_deathR | -8.19 | 3.11 | 0.4 | 0.4 |

三物種各測 25 棵樹、25 株石楠、3 顆指定小散石的中心，8 個朝向共 1,272 次，接線後誤放行 0 次。這是物件中心檢查，不能保證每一根枝葉都不接觸毛皮。接線副本的 inject、stamp 檢查及 smoke 的 Meshy、舊片段兩條路徑通過。
