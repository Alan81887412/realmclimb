# 第一幕異常巡檢

**走測未抵達碼頭**。低潮、低畫質 C，連續 5,577 格，水平路程 1,189.0 m，其中游泳 530 格。靜態檢查涵蓋 2,328 個放置點與組件、2,334 個網格、5,470,973 個三角形。承重檢查取其中 2,023 件。

## 優先覆核

1. **S1 南碼頭缺少連到岸上的步行面。** 第 5,577 格走到 (638.77, 235.14)，腳高 −0.55 m，甲板高 2.05 m。最後一段若只看平面位置，checkRoute 會給 0 個障礙。沿 Y=236，X=631 地面是 −1.50 m，X=632 才有甲板。請查 buildObjects 的 DKSEG、WALK 和城牆門洞，從門洞內較高的岸面接斜坡到甲板，避開牆角和木樁。驗收要從岸上連續走到甲板再走回。這次只驗步行與游泳，其他入口或跳躍可達性仍待另測。[側視圖](https://github.com/Alan81887412/realmclimb/blob/astra-t28-shots/map/dev/out/audit_1215/shore.jpg) · [當格視角](https://github.com/Alan81887412/realmclimb/blob/astra-t28-shots/map/dev/out/audit_1215/walk-5577-unreached.jpg)
2. **S2 西門橋頭側面卡步。** 第 1,050 格 (466.17, 247.00) 往西試探 0.2 m，可站面高差 0.82 m，超過 STEP 的 0.6 m，預檢沒有擋點。重算路線能過。建議核對 autoBridges 的端點、橋寬與岸坡接縫，補齊橋頭兩側的踏面。[當格視角](https://github.com/Alan81887412/realmclimb/blob/astra-t28-shots/map/dev/out/audit_1215/walk-1050-stuck.jpg)
3. **S2 河岸岩石碰撞。** 第 2,862 格 (431.15, 265.15) 腳高由 8.62 降至 8.40 m 後 blocked 成立，至第 2,921 格仍只移動 0.24 m。附近圓形碰撞中心約 (430, 266)。查 buildRocks、colCircle 及 step 落地與滑坡後的碰撞複查，確認是不是較高的上一格通過後才落入碰撞柱。[碰撞格](https://github.com/Alan81887412/realmclimb/blob/astra-t28-shots/map/dev/out/audit_1215/walk-2862-inside.jpg) · [卡步格](https://github.com/Alan81887412/realmclimb/blob/astra-t28-shots/map/dev/out/audit_1215/walk-2921-stuck.jpg)
4. **S2 前往第一盞燈時急降。** 第 3,992 格 (636.09, 381.29) 是陡岸下切，沒有測到腳底穿地。建議先看該岸是否預期可直接下水，再決定是否調坡。[當格視角](https://github.com/Alan81887412/realmclimb/blob/astra-t28-shots/map/dev/out/audit_1215/walk-3992-fall.jpg)

## 靜態判讀

- **先看哈頓棧道的轉角** (829.11, 559.86)。兩塊木板的單對三角面重疊約 2.99 m²，建議檢查 piles 轉彎處的 deck 端面，改斜切或用一塊轉接平台。另查 (895.22, 926.02) 的石牆與坡道。250 個共面候選中，178 個為同世界座標貼圖貼合，先降到 S3。單張圖只幫忙定位。[哈頓木板](https://github.com/Alan81887412/realmclimb/blob/astra-t28-shots/map/dev/out/audit_1215/static-03.jpg) · [石面與木板](https://github.com/Alan81887412/realmclimb/blob/astra-t28-shots/map/dev/out/audit_1215/static-04.jpg)
- **同材質嵌入** 集中在諾德水道石牆 (826.29, 864.41)、(866.02, 901.45)。查 buildObjects 以 RIV[2] 重採樣的兩岸短牆，必要時收短轉角。兩段都是幾何候選，若只是刻意封縫，可按點列白名單。
- **梅朵原巢丘** 的五段 HS1 外露約 28～35%，一個 MB1 外露 39.95%。act1Models 本來就壓扁巢丘與郵袋，先看辨識度再決定是否提高基座。[巢丘近照](https://github.com/Alan81887412/realmclimb/blob/astra-t28-shots/map/dev/out/audit_1215/static-05.jpg)
- **懸空** 未留下需改放置高度的項目。A13 外梯短托架側接牆身、倒木頂面另鋪行走板，已用小範圍白名單處理。[托架](https://github.com/Alan81887412/realmclimb/blob/astra-t28-shots/map/dev/out/audit_1215/static-07.jpg) · [倒木](https://github.com/Alan81887412/realmclimb/blob/astra-t28-shots/map/dev/out/audit_1215/static-01.jpg)

### 高潮複驗

另跑 [高潮 6,139 格](https://github.com/Alan81887412/realmclimb/blob/astra-t28-shots/map/dev/out/audit_1215/high/audit.md)，共 1,186.3 m，游泳 1,506 格。西門橋頭仍在第 1,050 格卡步。第 6,139 格抵達碼頭下方 (638.59, 235.73)，腳高 −0.28 m，距甲板仍差 2.33 m。兩個潮位都未測到穿地、越界或水中連續卡步。高潮路線沒有重現低潮岩石碰撞。以下表格為低潮主測。

S1 優先查路線中斷、穿地與越界。S2 查可恢復的卡步、碰撞和明顯幾何異常。S3 保留動態擋路、輕微或可能屬美術安排的候選。同一事件可能同時觸發碰撞與卡步。

|類別|S1|S2|S3|白名單|
|---|---:|---:|---:|---:|
|陸地卡步|0|2|0|0|
|水中卡步|0|0|0|0|
|穿地|0|0|0|0|
|急降|0|1|0|0|
|碰撞體內|0|1|0|0|
|越界|0|0|0|0|
|倒下|0|0|0|0|
|未抵達|1|0|0|0|
|懸空|0|0|0|88|
|陷地|0|0|6|80|
|嵌入|0|1|1|35|
|共面|0|53|197|0|

## 連續走測

出生點為 470.00, 243.00, 4.86。座標依序為地圖 X、Y、腳底高度，單位 m。checkRoute 欄依尋路次序列出各次預檢障礙數，空路徑記為 —。

|目標|目標 X, Y|容許半徑|抵達 X, Y, 高|末格|checkRoute|
|---|---|---:|---|---:|---|
|郵管站西門|583.50, 228.00|2.45|581.42, 229.02, 6.08|481|0|
|西門外環道|420.00, 255.00|3.45|423.12, 253.76, 10.59|1244|0、0|
|梅朵原掘獸巢|290.00, 120.00|2.05|290.75, 121.91, 3.25|2024|0|
|薩洛坡信號柱|585.00, 352.00|7.45|578.18, 349.40, 11.60|3703|1、0|
|退潮路石碑|620.00, 372.00|2.45|617.83, 370.98, 12.58|3899|0|
|第一盞導航燈柱|702.00, 352.00|3.45|700.94, 355.14, 6.92|4415|0|
|碼頭岸側|621.00, 231.00|3.45|622.76, 233.95, 4.97|5461|0|
|碼頭|641.00, 236.00|2.45|未抵達|—|—、投影 0|

|嚴重度|事件|前往|格|X, Y, 高|當格觀察|截圖|
|---|---|---|---:|---|---|---|
|S1|未抵達|碼頭|5577|638.77, 235.14, -0.55|到達碼頭投影下方，甲板高 2.05 m，主角高 -0.55 m|[walk-5577-unreached.jpg](https://github.com/Alan81887412/realmclimb/blob/astra-t28-shots/map/dev/out/audit_1215/walk-5577-unreached.jpg)|
|S2|急降|第一盞導航燈柱|3992|636.09, 381.29, 8.16|下墜速度 -7.20 m/s，離地 1.49 m|[walk-3992-fall.jpg](https://github.com/Alan81887412/realmclimb/blob/astra-t28-shots/map/dev/out/audit_1215/walk-3992-fall.jpg)|
|S2|碰撞體內|薩洛坡信號柱|2862|431.15, 265.15, 8.40|碰撞體中心約 430,266，上格腳高 8.62 m|[walk-2862-inside.jpg](https://github.com/Alan81887412/realmclimb/blob/astra-t28-shots/map/dev/out/audit_1215/walk-2862-inside.jpg)|
|S2|陸地卡步|薩洛坡信號柱|2921|431.15, 265.15, 8.40|2 秒移動 0.240 m，往 432,266，碰撞體中心約 430,266|[walk-2921-stuck.jpg](https://github.com/Alan81887412/realmclimb/blob/astra-t28-shots/map/dev/out/audit_1215/walk-2921-stuck.jpg)|
|S2|陸地卡步|西門外環道|1050|466.17, 247.00, 4.72|2 秒移動 0.261 m，往 465,247，前方可站面高差 0.82 m|[walk-1050-stuck.jpg](https://github.com/Alan81887412/realmclimb/blob/astra-t28-shots/map/dev/out/audit_1215/walk-1050-stuck.jpg)|

### 南碼頭岸邊剖面

[岸側補拍](https://github.com/Alan81887412/realmclimb/blob/astra-t28-shots/map/dev/out/audit_1215/shore.jpg)。沿 DKSEG 第二段中線比較地表與從甲板高度查詢的可站面。實際走測用主角當格高度。

|X, Y|gridH|walkTop|水位|
|---|---:|---:|---:|
|624, 236|4.14|4.14|—|
|625, 236|3.38|3.38|—|
|626, 236|2.49|2.49|—|
|627, 236|1.59|1.59|—|
|628, 236|0.73|0.73|—|
|629, 236|-0.11|-0.11|—|
|630, 236|-0.95|-0.95|—|
|631, 236|-1.50|-1.50|-1.00|
|632, 236|-2.05|2.05|-1.00|
|633, 236|-2.36|2.05|-1.00|
|634, 236|-2.43|2.05|-1.00|
|635, 236|-2.50|2.05|-1.00|

## 靜態優先清單

每種物件組合先看嚴重度最高的一筆。共面依最大重疊面積、嵌入依共同體積占比排序。下方可展開查看全部候選。

|級別|類別|物件|筆數|代表 X, Y, 高|量測|補拍|
|---|---|---|---:|---|---|---|
|S2|嵌入|BoxGeometry × BoxGeometry|2|826.29, 864.41, 5.75|共同實心 49.1375 m³，占較小件 57.5%|[static-02.jpg](https://github.com/Alan81887412/realmclimb/blob/astra-t28-shots/map/dev/out/audit_1215/static-02.jpg)|
|S2|共面|BufferGeometry × BufferGeometry|64|829.11, 559.86, 2.60|面距 ≤ 0.00 mm，共面 29930.01 cm²|[static-03.jpg](https://github.com/Alan81887412/realmclimb/blob/astra-t28-shots/map/dev/out/audit_1215/static-03.jpg)|
|S2|共面|BoxGeometry × BufferGeometry|2|895.22, 926.02, 9.80|面距 ≤ 0.60 mm，共面 5059.88 cm²|[static-04.jpg](https://github.com/Alan81887412/realmclimb/blob/astra-t28-shots/map/dev/out/audit_1215/static-04.jpg)|
|S3|陷地|HS1|5|290.46, 120.87, 3.22|最高外露 28.13%，全高 0.28 m|[static-05.jpg](https://github.com/Alan81887412/realmclimb/blob/astra-t28-shots/map/dev/out/audit_1215/static-05.jpg)|
|S3|陷地|MB1|1|290.22, 119.82, 3.14|最高外露 39.95%，全高 0.30 m|[static-06.jpg](https://github.com/Alan81887412/realmclimb/blob/astra-t28-shots/map/dev/out/audit_1215/static-06.jpg)|
|S3|共面|BoxGeometry × BoxGeometry|178|679.47, 591.93, 12.07|面距 ≤ 0.00 mm，共面 132907.89 cm²，同世界座標貼圖|[static-08.jpg](https://github.com/Alan81887412/realmclimb/blob/astra-t28-shots/map/dev/out/audit_1215/static-08.jpg)|
|S3|共面|SC1 內部|2|188.15, 440.36, 12.10|面距 ≤ 0.73 mm，共面 8.44 cm²|[static-09.jpg](https://github.com/Alan81887412/realmclimb/blob/astra-t28-shots/map/dev/out/audit_1215/static-09.jpg)|
|S3|共面|A16 內部|1|521.11, 208.89, 11.44|面距 ≤ 0.00 mm，共面 5.74 cm²|[static-10.jpg](https://github.com/Alan81887412/realmclimb/blob/astra-t28-shots/map/dev/out/audit_1215/static-10.jpg)|
|S3|共面|A15 內部|1|555.99, 202.36, 7.11|面距 ≤ 0.00 mm，共面 3.74 cm²|—|
|S3|共面|A09 內部|1|541.98, 298.11, 7.29|面距 ≤ 0.00 mm，共面 2.24 cm²|—|
|S3|共面|S5 內部|1|419.93, 250.43, 10.70|面距 ≤ 0.00 mm，共面 0.69 cm²|—|

<details><summary>陷地全部 6 筆</summary>

|級別|物件|X, Y, 高|量測|來源|
|---|---|---|---|---|
|S3|HS1|290.46, 120.87, 3.22|最高外露 28.13%，全高 0.28 m|act1Models|
|S3|HS1|290.14, 119.03, 3.01|最高外露 28.57%，全高 0.28 m|act1Models|
|S3|HS1|289.12, 119.57, 3.00|最高外露 29.40%，全高 0.28 m|act1Models|
|S3|HS1|290.97, 119.83, 3.13|最高外露 34.66%，全高 0.28 m|act1Models|
|S3|HS1|289.32, 120.71, 3.10|最高外露 34.93%，全高 0.28 m|act1Models|
|S3|MB1|290.22, 119.82, 3.14|最高外露 39.95%，全高 0.30 m|act1Models|

</details>

<details><summary>嵌入全部 2 筆</summary>

|級別|物件|X, Y, 高|量測|來源|
|---|---|---|---|---|
|S2|BoxGeometry × BoxGeometry|826.29, 864.41, 5.75|共同實心 49.1375 m³，占較小件 57.5%|程式幾何|
|S3|BoxGeometry × BoxGeometry|866.02, 901.45, 6.75|共同實心 41.4014 m³，占較小件 48.5%|程式幾何|

</details>

<details><summary>共面全部 250 筆</summary>

|級別|物件|X, Y, 高|量測|來源|
|---|---|---|---|---|
|S2|BufferGeometry × BufferGeometry|829.11, 559.86, 2.60|面距 ≤ 0.00 mm，共面 29930.01 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|800.14, 573.98, 2.60|面距 ≤ 0.00 mm，共面 9357.42 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|770.23, 544.09, 2.60|面距 ≤ 0.00 mm，共面 5197.01 cm²|程式幾何／程式幾何|
|S2|BoxGeometry × BufferGeometry|895.22, 926.02, 9.80|面距 ≤ 0.60 mm，共面 5059.88 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|799.79, 545.92, 2.60|面距 ≤ 0.00 mm，共面 4687.50 cm²|程式幾何／程式幾何|
|S2|BoxGeometry × BufferGeometry|894.72, 924.96, 9.66|面距 ≤ 0.60 mm，共面 4004.39 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|758.18, 537.87, 2.16|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|773.97, 652.89, 2.76|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|710.76, 649.43, 3.14|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|750.29, 651.31, 2.76|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|797.66, 654.47, 2.76|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|734.45, 651.01, 3.14|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|813.40, 656.27, 3.14|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|837.08, 657.85, 3.14|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|752.55, 533.82, 2.29|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|742.44, 650.04, 2.89|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|805.45, 656.49, 3.01|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|726.50, 651.23, 3.01|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|789.81, 653.19, 2.89|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|702.82, 649.65, 3.01|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|766.13, 651.61, 2.89|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|829.14, 658.07, 3.01|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|777.50, 545.38, 2.54|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|785.00, 545.38, 2.54|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|792.50, 545.38, 2.54|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|776.17, 562.66, 2.54|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|782.17, 565.66, 2.54|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|788.17, 568.66, 2.54|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|794.17, 571.66, 2.54|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|805.83, 548.34, 2.54|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|805.83, 571.66, 2.54|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|811.83, 551.34, 2.54|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|811.83, 568.66, 2.54|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|817.83, 554.34, 2.54|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|817.83, 565.66, 2.54|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|823.83, 557.34, 2.54|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|823.83, 562.66, 2.54|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|746.55, 530.42, 2.29|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|764.55, 540.62, 2.29|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|781.92, 652.67, 2.89|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|718.61, 650.70, 3.01|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|758.23, 651.09, 2.89|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|821.38, 655.42, 2.95|面距 ≤ 0.00 mm，共面 3750.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|860.70, 707.54, 2.34|面距 ≤ 0.00 mm，共面 3000.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|861.70, 715.04, 2.34|面距 ≤ 0.00 mm，共面 3000.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|862.70, 722.54, 2.34|面距 ≤ 0.00 mm，共面 3000.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|863.70, 730.04, 2.34|面距 ≤ 0.00 mm，共面 3000.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|864.70, 737.54, 2.34|面距 ≤ 0.00 mm，共面 3000.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|865.70, 745.04, 2.34|面距 ≤ 0.00 mm，共面 3000.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|866.70, 752.54, 2.34|面距 ≤ 0.00 mm，共面 3000.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|857.10, 787.18, 6.53|面距 ≤ 0.28 mm，共面 3000.00 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|845.09, 820.91, 4.26|面距 ≤ 1.03 mm，共面 2999.99 cm²|程式幾何／程式幾何|
|S2|BufferGeometry × BufferGeometry|841.09, 833.31, 3.89|面距 ≤ 1.73 mm，共面 2999.96 cm²|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|679.47, 591.93, 12.07|面距 ≤ 0.00 mm，共面 132907.89 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|624.53, 592.07, 12.07|面距 ≤ 0.00 mm，共面 132907.89 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|631.12, 592.32, 12.07|面距 ≤ 0.00 mm，共面 124120.07 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|672.88, 591.68, 12.07|面距 ≤ 0.00 mm，共面 124120.07 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|637.70, 592.57, 12.07|面距 ≤ 0.00 mm，共面 113664.47 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|666.30, 591.43, 12.07|面距 ≤ 0.00 mm，共面 113664.47 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|659.71, 591.18, 12.07|面距 ≤ 0.00 mm，共面 101541.12 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|644.29, 592.82, 12.07|面距 ≤ 0.00 mm，共面 101541.12 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|650.88, 593.07, 12.07|面距 ≤ 0.00 mm，共面 87750.00 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|897.65, 1092.00, 40.20|面距 ≤ 0.00 mm，共面 77647.06 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|952.35, 1088.00, 40.20|面距 ≤ 0.00 mm，共面 77647.06 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|530.25, 171.54, 6.05|面距 ≤ 0.00 mm，共面 72462.50 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|489.49, 173.80, 6.05|面距 ≤ 0.00 mm，共面 63591.59 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|631.49, 173.80, 6.05|面距 ≤ 0.00 mm，共面 62975.77 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|632.51, 318.20, 6.05|面距 ≤ 0.00 mm，共面 62975.77 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|489.56, 254.55, 6.05|面距 ≤ 0.00 mm，共面 62542.49 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|630.11, 171.60, 6.05|面距 ≤ 0.00 mm，共面 61729.78 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|490.45, 235.46, 6.05|面距 ≤ 0.00 mm，共面 61570.73 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|632.46, 250.46, 6.05|面距 ≤ 0.00 mm，共面 61069.87 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|631.54, 273.54, 6.05|面距 ≤ 0.00 mm，共面 61069.87 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|630.11, 319.59, 6.05|面距 ≤ 0.00 mm，共面 60581.74 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|491.89, 172.42, 6.05|面距 ≤ 0.00 mm，共面 59051.38 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|525.61, 171.46, 6.05|面距 ≤ 0.00 mm，共面 56582.10 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|631.98, 278.42, 6.05|面距 ≤ 0.00 mm，共面 55878.51 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|632.02, 245.58, 6.05|面距 ≤ 0.00 mm，共面 55878.51 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|490.33, 230.27, 6.05|面距 ≤ 0.00 mm，共面 55020.15 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|489.70, 259.81, 6.05|面距 ≤ 0.00 mm，共面 53056.43 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|826.57, 848.10, 5.56|面距 ≤ 0.00 mm，共面 25934.81 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|912.08, 1002.93, 8.56|面距 ≤ 0.00 mm，共面 25272.80 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|925.48, 996.65, 8.56|面距 ≤ 0.00 mm，共面 25272.80 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|887.62, 915.93, 7.13|面距 ≤ 0.00 mm，共面 25272.80 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|892.67, 926.70, 7.32|面距 ≤ 0.00 mm，共面 25272.80 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|895.19, 932.08, 7.41|面距 ≤ 0.00 mm，共面 25272.80 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|901.98, 981.41, 8.18|面距 ≤ 0.00 mm，共面 25272.80 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|907.03, 992.17, 8.37|面距 ≤ 0.00 mm，共面 25272.80 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|914.60, 1008.31, 8.65|面距 ≤ 0.00 mm，共面 25272.80 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|915.38, 975.12, 8.18|面距 ≤ 0.00 mm，共面 25272.80 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|920.43, 985.89, 8.37|面距 ≤ 0.00 mm，共面 25272.80 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|928.00, 1002.03, 8.65|面距 ≤ 0.00 mm，共面 25272.80 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|880.05, 899.79, 6.84|面距 ≤ 0.00 mm，共面 25272.80 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|912.86, 969.74, 8.08|面距 ≤ 0.00 mm，共面 25272.80 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|910.33, 964.36, 7.99|面距 ≤ 0.00 mm，共面 25272.80 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|885.09, 910.55, 7.03|面距 ≤ 0.00 mm，共面 25272.80 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|882.57, 905.17, 6.94|面距 ≤ 0.00 mm，共面 25272.80 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|904.50, 986.79, 8.27|面距 ≤ 0.00 mm，共面 25272.80 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|917.90, 980.50, 8.27|面距 ≤ 0.00 mm，共面 25272.80 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|890.14, 921.31, 7.22|面距 ≤ 0.00 mm，共面 25272.80 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|909.55, 997.55, 8.46|面距 ≤ 0.00 mm，共面 25272.80 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|922.95, 991.27, 8.46|面距 ≤ 0.00 mm，共面 25272.80 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|828.28, 868.28, 5.85|面距 ≤ 0.00 mm，共面 25218.19 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|838.35, 857.43, 5.85|面距 ≤ 0.00 mm，共面 25218.19 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|850.95, 869.13, 6.15|面距 ≤ 0.00 mm，共面 25218.19 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|832.48, 872.18, 5.95|面距 ≤ 0.00 mm，共面 25218.19 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|842.55, 861.33, 5.95|面距 ≤ 0.00 mm，共面 25218.19 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|846.75, 865.23, 6.05|面距 ≤ 0.00 mm，共面 25218.19 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|863.55, 880.83, 6.45|面距 ≤ 0.00 mm，共面 25218.19 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|867.75, 884.73, 6.55|面距 ≤ 0.00 mm，共面 25218.19 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|871.95, 888.63, 6.65|面距 ≤ 0.00 mm，共面 25218.19 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|859.35, 876.93, 6.35|面距 ≤ 0.00 mm，共面 25218.19 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|855.15, 873.03, 6.25|面距 ≤ 0.00 mm，共面 25218.19 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|810.85, 861.96, 5.62|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|814.62, 847.65, 5.62|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|690.42, 815.00, 4.91|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|701.71, 817.97, 4.97|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|786.39, 840.23, 5.46|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|793.92, 857.51, 5.52|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|797.68, 843.20, 5.52|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|662.20, 807.58, 4.75|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|729.94, 825.39, 5.14|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|758.16, 832.81, 5.30|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|822.14, 864.93, 5.68|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|769.45, 835.78, 5.36|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|805.21, 860.48, 5.59|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|808.97, 846.16, 5.59|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|679.13, 812.04, 4.85|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|718.65, 822.42, 5.07|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|667.84, 809.07, 4.78|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|696.07, 816.49, 4.94|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|707.36, 819.46, 5.01|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|713.00, 820.94, 5.04|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|752.52, 831.33, 5.26|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|775.10, 837.26, 5.39|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|776.98, 853.06, 5.43|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|780.74, 838.75, 5.43|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|792.03, 841.71, 5.49|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|799.56, 858.99, 5.55|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|803.32, 844.68, 5.55|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|816.50, 863.45, 5.65|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|820.26, 849.13, 5.65|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|673.49, 810.55, 4.81|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|735.58, 826.87, 5.17|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|763.81, 834.29, 5.33|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|724.29, 823.91, 5.10|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|741.23, 828.36, 5.20|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|684.78, 813.52, 4.88|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|746.87, 829.84, 5.23|面距 ≤ 0.00 mm，共面 25018.71 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|687.32, 826.80, 4.91|面距 ≤ 0.00 mm，共面 24708.34 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|698.61, 829.77, 4.97|面距 ≤ 0.00 mm，共面 24708.34 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|783.29, 852.03, 5.46|面距 ≤ 0.00 mm，共面 24708.34 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|659.09, 819.38, 4.75|面距 ≤ 0.00 mm，共面 24708.34 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|676.03, 823.84, 4.85|面距 ≤ 0.00 mm，共面 24708.34 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|726.84, 837.19, 5.14|面距 ≤ 0.00 mm，共面 24708.34 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|755.06, 844.61, 5.30|面距 ≤ 0.00 mm，共面 24708.34 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|766.35, 847.58, 5.36|面距 ≤ 0.00 mm，共面 24708.34 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|715.55, 834.22, 5.07|面距 ≤ 0.00 mm，共面 24708.34 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|760.71, 846.09, 5.33|面距 ≤ 0.00 mm，共面 24708.34 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|664.74, 820.87, 4.78|面距 ≤ 0.00 mm，共面 24708.34 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|709.90, 832.74, 5.04|面距 ≤ 0.00 mm，共面 24708.34 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|749.42, 843.13, 5.26|面距 ≤ 0.00 mm，共面 24708.34 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|772.00, 849.06, 5.39|面距 ≤ 0.00 mm，共面 24708.34 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|692.97, 828.29, 4.94|面距 ≤ 0.00 mm，共面 24708.34 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|704.26, 831.25, 5.01|面距 ≤ 0.00 mm，共面 24708.34 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|788.93, 853.51, 5.49|面距 ≤ 0.00 mm，共面 24708.34 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|670.38, 822.35, 4.81|面距 ≤ 0.00 mm，共面 24708.34 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|732.48, 838.67, 5.17|面距 ≤ 0.00 mm，共面 24708.34 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|738.13, 840.16, 5.20|面距 ≤ 0.00 mm，共面 24708.34 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|743.77, 841.64, 5.23|面距 ≤ 0.00 mm，共面 24708.34 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|721.19, 835.71, 5.10|面距 ≤ 0.00 mm，共面 24708.34 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|681.68, 825.32, 4.88|面距 ≤ 0.00 mm，共面 24708.34 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|884.14, 937.26, 7.41|面距 ≤ 0.00 mm，共面 24428.65 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|869.00, 904.97, 6.84|面距 ≤ 0.00 mm，共面 24428.65 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|876.57, 921.11, 7.13|面距 ≤ 0.00 mm，共面 24428.65 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|871.52, 910.35, 6.94|面距 ≤ 0.00 mm，共面 24428.65 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|899.29, 969.54, 7.99|面距 ≤ 0.00 mm，共面 24428.65 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|879.10, 926.50, 7.22|面距 ≤ 0.00 mm，共面 24428.65 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|881.62, 931.88, 7.32|面距 ≤ 0.00 mm，共面 24428.65 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|901.81, 974.92, 8.08|面距 ≤ 0.00 mm，共面 24428.65 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|874.05, 915.73, 7.03|面距 ≤ 0.00 mm，共面 24428.65 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|842.65, 878.07, 6.15|面距 ≤ 0.00 mm，共面 24333.58 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|838.45, 874.17, 6.05|面距 ≤ 0.00 mm，共面 24333.58 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|859.45, 893.67, 6.55|面距 ≤ 0.00 mm，共面 24333.58 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|855.25, 889.77, 6.45|面距 ≤ 0.00 mm，共面 24333.58 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|851.05, 885.87, 6.35|面距 ≤ 0.00 mm，共面 24333.58 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|863.65, 897.57, 6.65|面距 ≤ 0.00 mm，共面 24333.58 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|846.85, 881.97, 6.25|面距 ≤ 0.00 mm，共面 24333.58 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|631.32, 172.51, 6.05|面距 ≤ 0.00 mm，共面 14489.08 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|490.51, 172.68, 6.05|面距 ≤ 0.00 mm，共面 14330.82 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|631.50, 319.32, 6.05|面距 ≤ 0.00 mm，共面 14255.30 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|633.38, 188.00, 2.39|面距 ≤ 0.00 mm，共面 1823.16 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|633.38, 204.00, 2.39|面距 ≤ 0.00 mm，共面 1823.16 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|633.38, 214.67, 2.39|面距 ≤ 0.00 mm，共面 1823.16 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|633.38, 177.34, 2.39|面距 ≤ 0.00 mm，共面 1823.16 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|633.38, 182.67, 2.39|面距 ≤ 0.00 mm，共面 1823.16 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|633.38, 193.34, 2.39|面距 ≤ 0.00 mm，共面 1823.16 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|633.38, 198.67, 2.39|面距 ≤ 0.00 mm，共面 1823.16 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|633.38, 209.34, 2.39|面距 ≤ 0.00 mm，共面 1823.16 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|630.62, 241.33, 2.47|面距 ≤ 0.00 mm，共面 1783.52 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|626.40, 170.62, 2.58|面距 ≤ 0.00 mm，共面 1728.72 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|633.38, 282.67, 3.15|面距 ≤ 0.00 mm，共面 1446.83 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|633.38, 288.00, 3.26|面距 ≤ 0.00 mm，共面 1391.99 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|511.00, 173.38, 1.88|面距 ≤ 0.00 mm，共面 1386.67 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|505.75, 170.62, 3.27|面距 ≤ 0.00 mm，共面 1382.65 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|500.50, 170.62, 3.30|面距 ≤ 0.00 mm，共面 1370.09 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|633.38, 293.34, 3.39|面距 ≤ 0.00 mm，共面 1325.60 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|516.25, 173.38, 2.74|面距 ≤ 0.00 mm，共面 1318.00 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|491.38, 182.83, 2.77|面距 ≤ 0.00 mm，共面 1306.44 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|488.62, 188.25, 3.44|面距 ≤ 0.00 mm，共面 1300.08 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|495.25, 170.62, 3.46|面距 ≤ 0.00 mm，共面 1287.85 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|488.62, 193.66, 3.49|面距 ≤ 0.00 mm，共面 1277.35 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|633.38, 298.67, 3.54|面距 ≤ 0.00 mm，共面 1251.04 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|488.62, 199.08, 3.56|面距 ≤ 0.00 mm，共面 1238.52 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|491.38, 177.42, 3.08|面距 ≤ 0.00 mm，共面 1184.33 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|633.38, 304.00, 3.69|面距 ≤ 0.00 mm，共面 1176.18 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|633.38, 309.34, 3.84|面距 ≤ 0.00 mm，共面 1101.50 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|488.62, 204.50, 3.87|面距 ≤ 0.00 mm，共面 1084.98 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|521.50, 170.62, 3.92|面距 ≤ 0.00 mm，共面 1059.90 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|633.38, 314.67, 4.01|面距 ≤ 0.00 mm，共面 1013.42 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|620.80, 170.62, 4.42|面距 ≤ 0.00 mm，共面 813.31 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|488.62, 209.91, 4.46|面距 ≤ 0.00 mm，共面 792.87 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|488.62, 215.33, 5.09|面距 ≤ 0.00 mm，共面 480.33 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|615.20, 170.62, 5.42|面距 ≤ 0.00 mm，共面 315.83 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|488.62, 220.75, 5.55|面距 ≤ 0.00 mm，共面 251.49 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BufferGeometry × BufferGeometry|864.39, 766.42, 2.83|面距 ≤ 0.00 mm，共面 115.53 cm²|程式幾何／程式幾何|
|S3|BufferGeometry × BufferGeometry|859.37, 780.22, 7.33|面距 ≤ 0.00 mm，共面 105.55 cm²|程式幾何／程式幾何|
|S3|BufferGeometry × BufferGeometry|861.85, 773.39, 5.88|面距 ≤ 0.00 mm，共面 74.82 cm²|程式幾何／程式幾何|
|S3|BufferGeometry × BufferGeometry|858.81, 700.18, 1.96|面距 ≤ 0.00 mm，共面 66.75 cm²|程式幾何／程式幾何|
|S3|BufferGeometry × BufferGeometry|739.27, 529.31, 2.16|面距 ≤ 0.00 mm，共面 56.05 cm²|程式幾何／程式幾何|
|S3|BufferGeometry × BufferGeometry|845.09, 656.50, 2.76|面距 ≤ 0.00 mm，共面 33.03 cm²|程式幾何／程式幾何|
|S3|BufferGeometry × BufferGeometry|854.37, 793.98, 5.62|面距 ≤ 0.00 mm，共面 26.06 cm²|程式幾何／程式幾何|
|S3|BufferGeometry × BufferGeometry|769.33, 561.34, 2.18|面距 ≤ 0.00 mm，共面 18.53 cm²|程式幾何／程式幾何|
|S3|BufferGeometry × BufferGeometry|838.86, 839.43, 3.84|面距 ≤ 0.00 mm，共面 10.87 cm²|程式幾何／程式幾何|
|S3|BufferGeometry × BufferGeometry|694.90, 649.50, 2.78|面距 ≤ 0.00 mm，共面 9.42 cm²|程式幾何／程式幾何|
|S3|SC1 內部|188.15, 440.36, 12.10|面距 ≤ 0.73 mm，共面 8.44 cm²|act1Models／act1Models|
|S3|SC1 內部|206.07, 428.39, 10.37|面距 ≤ 0.73 mm，共面 8.44 cm²|act1Models／act1Models|
|S3|BufferGeometry × BufferGeometry|849.37, 807.71, 4.63|面距 ≤ 0.00 mm，共面 6.64 cm²|程式幾何／程式幾何|
|S3|BufferGeometry × BufferGeometry|851.87, 800.85, 5.22|面距 ≤ 0.00 mm，共面 6.58 cm²|程式幾何／程式幾何|
|S3|A16 內部|521.11, 208.89, 11.44|面距 ≤ 0.00 mm，共面 5.74 cm²|TOWN 藥草屋／TOWN 藥草屋|
|S3|A15 內部|555.99, 202.36, 7.11|面距 ≤ 0.00 mm，共面 3.74 cm²|TOWN 公共廚房／TOWN 公共廚房|
|S3|BufferGeometry × BufferGeometry|842.86, 827.03, 3.89|面距 ≤ 0.00 mm，共面 3.00 cm²|程式幾何／程式幾何|
|S3|A09 內部|541.98, 298.11, 7.29|面距 ≤ 0.00 mm，共面 2.24 cm²|TOWN 瓦登會／TOWN 瓦登會|
|S3|BoxGeometry × BoxGeometry|526.75, 173.37, 6.05|面距 ≤ 0.00 mm，共面 1.04 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|630.63, 277.33, 6.05|面距 ≤ 0.00 mm，共面 1.03 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|630.63, 246.66, 6.05|面距 ≤ 0.00 mm，共面 1.03 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|491.37, 226.17, 6.05|面距 ≤ 0.00 mm，共面 1.01 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|491.37, 231.59, 6.05|面距 ≤ 0.00 mm，共面 1.01 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|BoxGeometry × BoxGeometry|491.37, 258.59, 6.05|面距 ≤ 0.00 mm，共面 0.98 cm²，同世界座標貼圖|程式幾何／程式幾何|
|S3|S5 內部|419.93, 250.43, 10.70|面距 ≤ 0.00 mm，共面 0.69 cm²|placeModels／PM／placeModels／PM|

</details>

## 設計豁免

白名單只改分類，原始量測與命中理由都保留在 run.json。

- 散石可組成岩堆，保留岩堆對行走的碰撞檢查（17 筆）
- 法倫谷巨倒木另鋪可走薄板（2 筆）
- 城內牆段與角塔用石砌基礎相接，僅豁免地基高度（16 筆）
- 跨河橋面由端部或鄰段承重，橋跨中央設計留空（48 筆）
- 碼頭板由木樁與相鄰板支承，保留甲板下方空間（36 筆）
- buildRocks 的坡地散石屬地形裝飾，埋進坡面不當作小道具（80 筆）
- A13 地圖屋外梯短托架側接牆身，底下留空（4 筆）

## 重跑與維護

以 `dad3af0`（#71）為基準，採用正式頁面及 r128。從儲存庫根目錄在有 Chromium 的環境執行。若使用 Playwright 自帶的瀏覽器且系統也有 chromium，可用 `CHROMIUM` 指定路徑。已有三維套件可設 `THREE` 指向 three 套件目錄。

```sh
python3 -m pip install playwright numpy scipy
python3 -m playwright install chromium
npm install --no-save --no-package-lock three@0.128.0
python3 map/dev/test/audit/test_audit.py
node map/dev/test/audit/test_walk.cjs
python3 map/dev/test/audit/audit.py
```

- 腳本沿用 smoke.py 的回環伺服器和 three 路由，預設在 `map/dev/out/audit_1215/` 寫入 `audit.md`、`run.json` 與 JPEG。看本輪報告列出的圖名即可。要保存多輪請各自指定 `--out`。本次[原始資料與截圖](https://github.com/Alan81887412/realmclimb/tree/astra-t28-shots/map/dev/out/audit_1215) 獨立存放。
- 預設跑低潮，`--tide mid` 與 `--tide high` 可驗其他潮位。自動化若只攔 S1，可加 `--fail-on 1`，如有未豁免的 S1 會在產出報告後回傳 1。指定 2 會連 S2 一起攔。預設有候選仍可正常結束。模組接點缺失、載入或繪製失敗就要先修巡檢環境。
- 改 [allow.json](../test/audit/allow.json) 後可加 `--refresh` 沿用同一份 run.json 重新分類。截圖沿用原輪，新增或解除豁免後要補拍須完整再跑。`--base` 可指定帶尾斜線的圖片網址前綴。規則需精確比對 `kind` 與 `key`，可加 `center`、`radius` 限定圓形範圍以及 `maxZ` 限高。新規則建議只限特定點並寫下意圖。例如下列格式只會匹配離該點 0.5 m 內的同一款模型，範例未啟用。

```json
{"kind":"buried","key":"MB1","center":[290.22,119.82],"radius":0.5,"reason":"經覆核的半埋郵袋"}
```

**不需擴充正式 __dbg**。只在 Playwright 攔截的回應中標上來源、保留合批前網格和路線表，讀取現有 __dbg、__v6。轉換接點由 audit.py 的 instrument 與 inventory.py 明列。若改寫 placeM、instM、staticCands、wallLOD 或 sweep.INVENTORY，先核對對應字串、LOD 門檻、物件數和必要資產清單。

### 判定與限制

1. 出生點取 P，郵管站取 TOWN 西側，途經 ROUTES.ring 的西門外路點。巢與碑取 MAIN，信號柱取 SIG，導航燈柱取 LAMPS 第一盞。由 ROUTES.water 岸邊進 DKSEG 南碼頭。半徑包含 0.45 m 控制容差，信號柱以能靠近觀測台為準。碼頭還須著地、未游泳，腳高和甲板差小於 0.2 m。
2. 1 m 八向加權 A* 做引導，checkRoute 做預檢。30 Hz 持續送 W 和鏡頭方向，使用真實 frame、step、tryMove、滑坡、游泳、生物與 NPC。移動期間不寫主角位置、不傳送、不跳躍。只跳過平常的 GPU 送繪，出事用當格鏡頭重繪。每 15 格保留軌跡，偵測逐格進行。2 秒淨位移小於 0.3 m 就存證並繞行，當格水深大於零或游泳時列水中卡步。同段同類事件 60 格內只取一次。每次尋路至多探索 9 萬格，單段至多 10 次規劃。失敗停止並留下未抵達記錄。生物與巡走角色會改變路徑及格號。
3. 腳底較當格 walkTop 低逾 1 mm 算穿地。非游泳下墜超過 7 m/s 且離地大於 1 m 另記急降。移動後用 blocked 複查主角半徑，命中只能說明該格身在碰撞範圍，未必由攻擊推入。越界沿用 tryMove 的 X 3～1197、Y 3～1097。
4. 靜態檢查取同一時刻啟用的放置模型、城牆、塔、橋、碼頭、樁、散石及可合批的程式幾何。排除隱藏破損版、樹冠、任務菱形、透明光暈及動態角色。匯入物用單一中景模板，組合件共用支撐。從實際低點、下向三角面和坡側取樣，垂直比對 gridH、waterAt 與附近其他網格的射線交點。有一處支撐即不報整件浮空。程式組件只對圓柱和水平跨度 ≤4 m 的方塊測支撐，橫樑與欄杆仍可支撐別件。陷地檢查取高 0.05～2.5 m、水平跨度 ≤4 m 的單網格小件，取樣點最大離地高度除以全高，小於 40% 列候選。
5. 同材質 ID、不同物件在共同投影內打 16 × 16 根垂直射線，對進出面成對積分，共同實心達 0.0005 m³ 且占較小件至少 25% 才報。奇數交點略過。薄片、開放網格和內部重疊殼會影響估算。
6. 共面檢查每對相鄰網格及單網格內部，法線夾角 ≤0.5°、頂點至面距 <1 cm、裁切後有重疊面積。沿面法線選兩者皆在該 LOD 的觀察點，檢查面向、地形和第三面遮擋。每對保留最大可見重疊一筆。這是同視線可見的幾何候選，不能證明連續畫面真的閃爍。僅測中景與有限視線，可能漏掉斜視角、近景專有面、植被遮擋或透明度造成的差異。靜態補拍在走測後才移動串流中心並隱藏主角，每組取一張，最多十組。
