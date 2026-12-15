# 第一幕沿途豐富度基準 · T30

基準為 main `a4bd796`（#78），低畫質、方案 C、低潮。主線與六站共 30 個不重複站點，每站八向。[全部 240 張截圖與逐視角數字](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/views.md) 留在獨立分支 `astra-t30-shots`。文中座標用地圖 X、Y，0° 看向 +Y，90° 看向 +X。

## 先試哪裡

1. **舊郵筒往梅朵原**。08 和 06 只隔約 4 m，兩站的中景覆蓋中位數都不到 2.5%。08 朝 270° 的郵筒在近景，往後一整段沒有中景物件。先用一組半開的牧地邊界同時補這兩站。往巢穴走到 18，八向裡有六向只見 TA，同款占比都達 100%，但站點輪廓起伏已達 7.29%。這裡宜換低矮植被，保留樹間空隙。
2. **西市到廣場兩側**。16 朝 90° 只有 7.79%，仍看得到 14 款，近牆也遮住部分畫面。02 朝 90° 已有 18 款，最大宗才占 26.41%。先把運貨與休息用具聚到井邊、郵管站前，留出營火、攤販和穿行視線。東市八向中位數已達 30.17%，可當城內對照。
3. **導航燈回望退潮路**。河岸最低的是 26 游泳段與 25 下水坡，三個方向為零，水道和出入口宜留空。優先看 13 朝 225°，覆蓋僅 0.08%，其中 SB 占 95.31%。用兩岸高低錯開的植被交代方向。另看 28 朝 45°，雖有零星散石，沒有一款達到辨識門檻。碼頭被棧板拉高到約 40%，朝水的兩格卻只有約 14%，適合補漁業活動。

## A　現有模型與程式先試

下列是組中心與建議數量，組內物件需錯開。陸地候選以 1 m 格點粗查坡度、高水位、既有占地與行走軌跡。甲板和水面另按 DKSEG 與水位挑點。尚未實擺，實際外框、碰撞、視線及潮差都要再驗。末欄為優先複拍的站號與方向。

|區域與組中心 X,Y|組合與安排|複拍|
|---|---|---|
|西市井旁 (548,234)|P1 手推車 1、P2 貨箱 2、P33 麻袋 1，車把斜向井邊，貨物集中一側|16/045、02/270|
|廣場西北緣 (551,223)|P5 長凳 1、P34 花箱 1、P15 水桶 1，朝向廣場，留井邊取水路|16/090、02/270|
|郵管站前 (567,223)|P2 貨箱 2、P32 木桶 1，圍一角，給工作台留位。旁邊屋簷掛短旗 1，沿街屋頂只挑一座有煙囪的做淡煙|02/090、15/270|
|郵筒外 (406,250)|FN1 木柵 2 段錯開、HB1 乾草捆 2、SB 灌木 2，缺口朝路，柵根刷一小片踩淡草色|08/270、06/225|
|梅朵原 (397,220)、(364,183)|每組 SB 2、散石 3、現有野花卡 1 小叢，分別靠坡腳及樹緣，避免等距複製|17/045、18/090|
|薩洛坡 (572,364)、石碑旁 (628,372)|前者 SB 2、散石 3，後者只用貼坡草卡 3，保留石碑、信號柱輪廓|07/315、10/090|
|北碼頭 (640,209)|P2、P32、P15 各 1，底部取甲板頂，避開奧倫。水面上方遠處可做 3 隻循環飛鳥|04/135、04/090|

## B　第一批七款到齊後

|模型|建議落點與數量|複拍與限制|
|---|---|---|
|石楠矮灌|(404,245) 3 叢、(364,183) 2 叢、(690,336) 2 叢|08/225、18/090、13/225。第二組換掉 A 的 SB，避免同位疊放|
|風歪枯樹|(404,245) 1 棵，石楠放背風側|06/225、08/270。樹幹偏離郵筒與路線連線|
|垂柳|(691,350)、(696,382) 各 1 棵|13/270、26/090。垂枝朝水，若遮導航燈先撤第一棵|
|晾魚架 P17|(647,234) 1 架，南碼頭靠邊沿棧道長向|05/090、05/045。讓出 X 約 649.5 的巡走線，底取 DKSEG 南段頂高|
|小舢舨 P16|(650,220) 1 艘，兩碼頭間靠北側|04/090、12/045。此點低潮水深約 1.5 m，船身隨 waterAt 升降，另驗船頭船尾與棧板間距|
|工作台 P11|(567,223) 1 張，A 的貨箱移至桌側|02/090、15/270。桌面朝郵管站，別壓主路|
|石水槽 P9|(545,223) 1 座，與原井形成取水區|16/090、02/270。井與水槽之間保留可走空間|

驗收先比同向截圖，再看數字。郵筒應出現第二層景物，梅朵原要看 TA 占比是否下降，廣場要能看清貨物成組且路面仍暢通。最後重跑 T28 檢查卡路與浮空。炊煙、旗布和鳥群主要看實拍，無需為提高分數在水道放雜物。

## 量法與分區排名

沿用 [sweep.py](../test/visual/sweep.py) 的站點與移位邏輯，取出生、西門、廣場、東市、兩座碼頭、城外、薩洛坡與任務點，補入 16 個 T28 主線軌跡採樣點。站位採遊戲移位後的實際位置。這是定點抽樣，沒有沿路每格打分。

- **覆蓋**。實拍 640×360，同一鏡位再畫 384×216 的物件識別圖。以相機到可見表面像素的直線距離 8～60 m 為限，物件像素除以完整畫面 82,944 像素。近物、地面、底草與水面會擋住後方但不計分。建築、橋、棧板都計入。角色、任務標記與透明特效等略過。識別圖近似靜態幾何，不模擬霧中對比、風吹及透明混合。
- **款數與最大宗**。以資產鍵合併實例與 LOD，同一款累計至少 16 像素才算一款。最大宗用最多像素的一款除以全部中景物件像素，包含未達 16 的碎片，無物件時留空且不參與占比中位數。共用模型的樹種及未標記的程式幾何會合併，款數偏保守。
- **起伏**。全距離每列直向掃描第一個非天空像素，取各欄高度標準差除以圖高。近牆也會改變結果，天空全被擋時為零。可用原始資料的 open（頂端見天空的欄數百分比）辨別遮擋。
- 各欄分別取八方向中位數，款數可有半款。各區依覆蓋由低到高，同值再看款數。末兩欄是本站最低兩向的覆蓋與截圖連結，不把各項硬加成美感分數。

### 城鎮

|順位|站點與實際 X, Y|覆蓋 %|款數|最大宗 %|起伏 %|最低方向|次低方向|
|---:|---|---:|---:|---:|---:|---|---|
|1|16 西市路口（542.0, 228.0）|15.57|15.00|48.29|5.50|[90° · 7.79%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/16_090.jpg)|[45° · 10.87%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/16_045.jpg)|
|2|02 營火廣場（558.0, 232.0）|17.61|18.50|32.43|4.65|[90° · 15.67%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/02_090.jpg)|[270° · 15.94%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/02_270.jpg)|
|3|14 西門內街（524.0, 243.0）|24.24|14.00|45.08|4.19|[45° · 16.96%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/14_045.jpg)|[315° · 22.19%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/14_315.jpg)|
|4|01 西門（490.0, 245.0）|25.74|11.00|48.34|5.44|[270° · 21.18%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/01_270.jpg)|[315° · 22.54%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/01_315.jpg)|
|5|15 郵管站西側（581.4, 229.0）|26.33|14.50|51.94|4.37|[270° · 10.84%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/15_270.jpg)|[315° · 11.19%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/15_315.jpg)|
|6|03 東市（584.0, 211.0）|30.17|16.00|32.32|4.35|[270° · 20.51%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/03_270.jpg)|[315° · 20.87%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/03_315.jpg)|

### 草原

|順位|站點與實際 X, Y|覆蓋 %|款數|最大宗 %|起伏 %|最低方向|次低方向|
|---:|---|---:|---:|---:|---:|---|---|
|1|08 01 拾得者收（419.9, 251.3）|1.33|2.00|70.51|4.00|[270° · 0.00%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/08_270.jpg)|[225° · 0.17%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/08_225.jpg)|
|2|06 城牆外原野（420.0, 255.0）|2.41|2.50|65.48|3.93|[225° · 0.78%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/06_225.jpg)|[315° · 0.91%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/06_315.jpg)|
|3|17 梅朵原南（382.0, 214.0）|7.92|2.00|62.00|4.64|[45° · 1.06%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/17_045.jpg)|[0° · 1.47%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/17_000.jpg)|
|4|18 梅朵原中（346.0, 178.0）|7.98|1.00|100.00|7.29|[90° · 1.44%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/18_090.jpg)|[270° · 4.30%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/18_270.jpg)|
|5|24 燈線起坡（595.0, 362.0）|8.48|4.50|65.37|4.73|[90° · 2.80%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/24_090.jpg)|[45° · 4.11%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/24_045.jpg)|
|6|19 巢丘前（310.0, 142.0）|8.59|2.00|68.18|4.38|[135° · 5.44%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/19_135.jpg)|[90° · 5.87%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/19_090.jpg)|
|7|00 出生點（470.0, 243.0）|13.40|5.00|55.57|3.60|[315° · 4.73%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/00_315.jpg)|[225° · 11.45%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/00_225.jpg)|
|8|07 薩洛坡信號柱／04 遠岸的第一盞燈（582.1, 352.0）|13.47|4.00|49.64|4.42|[45° · 5.28%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/07_045.jpg)|[315° · 6.48%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/07_315.jpg)|
|9|09 02 草地上的第二串腳印（290.0, 120.0）|13.74|3.00|61.41|4.82|[135° · 7.00%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/09_135.jpg)|[45° · 9.83%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/09_045.jpg)|
|10|21 城西南坡（467.0, 304.0）|14.15|4.00|56.43|4.88|[180° · 8.37%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/21_180.jpg)|[225° · 9.33%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/21_225.jpg)|
|11|11 02 梅朵原巡守哨（260.0, 330.0）|18.91|3.50|85.81|3.95|[135° · 11.36%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/11_135.jpg)|[90° · 12.85%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/11_090.jpg)|
|12|23 薩洛坡西（553.0, 340.0）|20.46|5.00|50.18|6.73|[180° · 11.80%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/23_180.jpg)|[270° · 16.58%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/23_270.jpg)|
|13|22 南牆外（507.0, 325.0）|27.52|6.00|58.33|4.99|[0° · 11.18%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/22_000.jpg)|[315° · 15.59%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/22_315.jpg)|

### 河岸

|順位|站點與實際 X, Y|覆蓋 %|款數|最大宗 %|起伏 %|最低方向|次低方向|
|---:|---|---:|---:|---:|---:|---|---|
|1|26 河中泳段（674.0, 385.0）|0.18|1.00|100.00|3.27|[315° · 0.00%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/26_315.jpg)|[225° · 0.02%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/26_225.jpg)|
|2|25 退潮路下水坡（639.2, 383.0）|0.23|1.00|100.00|1.77|[90° · 0.00%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/25_090.jpg)|[270° · 0.00%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/25_270.jpg)|
|3|13 04 第一盞燈（700.4, 353.5）|0.88|2.00|90.56|5.36|[225° · 0.08%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/13_225.jpg)|[270° · 0.19%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/13_270.jpg)|
|4|20 西河灘（436.0, 269.0）|1.77|2.00|69.29|3.40|[45° · 0.64%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/20_045.jpg)|[270° · 1.00%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/20_270.jpg)|
|5|27 北返河灣（685.0, 308.0）|2.87|4.00|56.50|4.68|[0° · 1.21%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/27_000.jpg)|[135° · 1.52%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/27_135.jpg)|
|6|10 03 退潮時才露出的路（619.9, 373.3）|5.29|3.00|68.70|4.08|[90° · 0.29%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/10_090.jpg)|[45° · 1.29%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/10_045.jpg)|
|7|28 東橋南（638.0, 271.0）|13.84|7.50|86.38|1.31|[45° · 0.01%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/28_045.jpg)|[90° · 4.47%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/28_090.jpg)|
|8|12 03 城碼頭潮位柱（631.9, 225.3）|30.83|12.00|39.60|4.04|[45° · 14.74%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/12_045.jpg)|[0° · 24.54%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/12_000.jpg)|
|9|29 碼頭岸側（626.0, 234.0）|31.29|13.00|42.86|3.30|[270° · 16.02%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/29_270.jpg)|[315° · 23.40%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/29_315.jpg)|
|10|05 碼頭2（641.0, 236.0）|40.05|9.50|49.14|4.98|[90° · 14.06%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/05_090.jpg)|[45° · 17.47%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/05_045.jpg)|
|11|04 碼頭1（641.0, 212.0）|41.08|8.00|46.35|5.38|[90° · 13.90%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/04_090.jpg)|[135° · 16.04%](https://github.com/Alan81887412/realmclimb/blob/astra-t30-shots/map/dev/out/richness_1215/04_135.jpg)|

## 重跑與同機位差值

在儲存庫根目錄執行。可用 THREE 指向已安裝的 three 套件目錄，CHROMIUM 指向本機 Chromium。基準於 Linux 使用 `AUDIT_MESA=1`（ANGLE / Mesa 軟體繪製），其他環境可省略，盡量讓前後兩輪用相同瀏覽器與後端。

```sh
python3 -m pip install playwright numpy
python3 -m playwright install chromium
npm install --no-save --no-package-lock three@0.128.0
git fetch origin astra-t30-shots
git show origin/astra-t30-shots:map/dev/out/richness_1215/measures.json > /tmp/t30-before.json
python3 map/dev/test/visual/richness.py /tmp/t30-after --before /tmp/t30-before.json
```

每輪用新目錄。省略 `--before` 可另建基準。輸出為逐張 JPG、measures.json（含相機矩陣與各款像素數）、ranking.md、views.md。加基準會沿用原投影，實際相機仍受遊戲碰撞限制。changes.csv 列每向前值、後值與後減前（款數或百分點）。站名不同、缺基準或矩陣元素差超過 0.00001 時不計差值，先看是否擋鏡。加 `--report-only` 可就地重建表格，不開瀏覽器。

用同版地圖加 `--limit 2` 實拍重跑出生點、西門，16/16 同機位，覆蓋、款數、最大宗占比、起伏最大絕對差各為 0。這是重拍檢查，尚未測量擺設後的改善幅度。工具只在測試頁回應中加入資產標籤，若接點異動請依錯誤訊息核對 [richness.py](../test/visual/richness.py) 與 [richness.js](../test/visual/richness.js)。
