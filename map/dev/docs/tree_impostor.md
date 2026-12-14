# T25 遠景樹看板

**建議從 low 試接。** 160 m 外五種樹共用一個 InstancedMesh，每棵兩個三角形。迷斯林方向遠樹由 650,420 面降至 2,958 面。果園原本全是單批闊葉遠樹，加入看板後全樹多一次呼叫。實機仍要觀察填色成本。這份 PR 沒有修改正式頁面、碰撞或遊戲數值。

## 畫面

每兩列為一組，上列是原版，下列是接線後。依序為蘋果樹、垂層杉、枯樹。使用正式樹的矩陣、顏色與霧，隔離其他物件和主角遮擋效果，改變 FOV 保持同一畫幅供放大比較。low 原本在 8、22、40 m 分級，40 到 160 m 是遠景網格。這次保留這三個原有切點，沒有消除 40 m 舊模型自身的輪廓差。

![近中遠與轉換帶](img/t25/lod.png)

同一批樹在 8、22、40、144 m 逐像素比對，每通道差不超過 1。下表為接線後在各距離前後 1 cm 的畫面差異，152² 像素中任一 RGB 通道相差超過 12 的像素數。包含一棵高 55 m 的三柱杉。150 m 處放大可見交替點陣，160 m 交接取樣沒有突跳。

|樹型及高度|140 m|144 m|150 m|156 m|160 m|
|---|---:|---:|---:|---:|---:|
|oak 6.2 m|0|0|7|0|0|
|fir 16.5 m|0|0|5|0|0|
|dead 6.3 m|0|0|1|0|0|
|fir 55 m|0|0|4|1|0|

## 實景與提交量

main 805056a。Chromium、SwiftShader、three r128、low，960 × 540。只在測試 HTTP 回應暫掛分流。每個鏡位先後跑同一個 updTrees，累加 renderer.renderBufferDirect 前後的 renderer.info.render 差值。只計主畫面的樹木，關閉陰影圖，非全場景 FPS。遠景欄以各實例樹根查回原樹，按 updTrees 的 d ≥ 160 分面數，呼叫數為含這些樹的批次數，同一批也可能含 160 m 內的樹。全樹欄包含過渡帶雙份提交。枯樹舊版遠景有樹和幹兩個簡化網格，合併後只算一張板。

|鏡位與對照|遠樹棵數|遠景三角形|遠景呼叫|全樹三角形|全樹呼叫|
|---|---:|---:|---:|---:|---:|
|出生點 [原](img/t25/0-mesh.jpg)／[新](img/t25/0-cards.jpg)|241|136,840 → 482|6 → 1|171,438 → 35,100|8 → 5|
|迷斯林方向 [原](img/t25/1-mesh.jpg)／[新](img/t25/1-cards.jpg)|1,479|650,420 → 2,958|6 → 1|867,562 → 220,308|11 → 10|
|果園 [原](img/t25/2-mesh.jpg)／[新](img/t25/2-cards.jpg)|404|242,400 → 808|1 → 1|440,194 → 198,698|3 → 4|
|關霧俯瞰 [原](img/t25/3-mesh.jpg)／[新](img/t25/3-cards.jpg)|3,020|1,423,120 → 6,040|6 → 1|1,423,120 → 6,040|6 → 1|

## 圖集與限制

- [離線工具](../assets_src/trees/impostor.mjs) 開啟實際地圖，讀取 S1T、s1M 與 treeNear。oak、birch 現在都用 TA 蘋果樹，fir、pine 都用 FR 垂層杉，dead 使用 treeGeo 的 tree_dead。舊 g/tree_oak 等四個暫代模型沒有進入目前的載入流程。TAf 600 面、FRf 450 面，直接使用 s1Geo 定好樹根和尺度的遠景網格。枯樹用近景有枝條的網格烘製，避免原版 160 m 突變為柱體。
- [圖集](../render/trees.png) 為 1024² RGBA PNG，約 547 KiB，RGBA8 含 mip 約 5.33 MiB，原遠景網格仍供 160 m 內使用。每格 84²，以三倍尺寸繪製後縮小。每種 12 方位 × 仰俯角 −30°、0°、30°、60°，共 144 格。俯仰超出範圍時取最近一列。固定場景 SUNDIR 和半球光，烘入簡單明暗。隨機偏色保留，烘好的亮面會跟樹旋轉，不能完全重現世界光向。
- [執行模組](../render/impostor.mjs) 在頂點著色器用各樹局部視線計算方位，保留高度、寬窄和朝向。片段著色器對相鄰角度做四次預乘 alpha 取樣，裁掉空白、寫深度，使用 r128 的 fog chunks。看板不投影也不接影，太陽陰影圖只覆蓋主角附近。密林重疊、關霧俯瞰的填色成本和手機實機 FPS 尚未量測。
- 140 m 開始提交兩種表示，144～156 m 用互補螢幕點陣漸變，160 m 停交網格。兩端各 4 m 對應 updTrees 的位移快取，過渡權重每次繪製依鏡頭重算。若調大快取距離也要擴大緩衝區。r128 不會給 Lambert 自動填 cameraPosition，兩層均以 viewMatrix 還原鏡頭位置。

## Claude 接線

1. 在 placeTrees 完成後背景載入，不佔模型 gate。保留原版模型初始化。模組、圖集或個別樹型未就緒時仍走原邏輯。建立時及每次 loadS1Model 建好 s1M[t].f、setTreeGLB 建好 treeNear.dead 後都呼叫 bindTrees，讓非同步完成順序不影響結果。下例的變數放在樹系統作用域。

```js
let cards = null
function bindTrees() {
  if (!cards) return
  for (const t in S1T) cards.bind(t, S1T[t], s1M[t]?.f)
  cards.bind('dead', 'dead', treeNear.dead)
  lastTreeUpd = null
}
// 在 TREES 填完後執行一次
import('./dev/render/impostor.mjs')
  .then(m => m.createTreeCards(THREE, scene, TREES.length))
  .then(c => { cards = c; bindTrees() })
  .catch(e => console.warn('沿用樹網格', e))
```

2. updTrees 的快取提前返回之後、走訪 TREES 之前呼叫 `cards?.begin()`。保留 FCUT、朝向剔除和 d 計算。S1 分支保留 o3.updateMatrix()，接下來改為以下順序。只有 add 回傳 true 才跳過網格，不能先遞增 sc。

```js
const L = d < Q.close && S.c ? 'c' : d < Q.near ? 'n' : d < Q.mid ? 'm' : 'f'
const b = .91 + .18*u, hh = (w-.5)*.08
tc.setRGB(b*(1+hh), b, b*(1-hh))
if (L === 'f' && cards?.add(e.t, o3.matrix, d, tc)) continue
const i = sc[e.t][L]++
S[L].setMatrixAt(i, o3.matrix)
S[L].setColorAt(i, tc)
continue
```

3. 非 S1 分支在設定 o3.position、rotation 後、原 if(isNear) 前插入下段。必須使用 treeNear.dead 的縮放基準。

```js
if (cards && e.t === 'dead' && treeNear.dead) {
  o3.scale.setScalar(e.s / 1.15)
  o3.updateMatrix()
  if (cards.add(e.t, o3.matrix, d)) continue
}
```

4. 走完 TREES，在原本更新各 InstancedMesh.count 的迴圈前呼叫 `cards?.end()`。只在重建分級時 begin／end。要撤銷時執行 `cards?.dispose(); cards = null; lastTreeUpd = null`，再跑 updTrees，會還原材質掛鉤。若之後新增樹種模型，請擴充圖集與 bind 對照，勿讓其他樹誤用現有格子。

## 重跑

Node 24、Chromium（可用 CHROMIUM 指定路徑）。第一條 node 指令重烘圖集，第二條產生 JPEG、PNG 與 stats.json。腳本會核對接點唯一、圖集邊界、舊網格畫面、160 m 像素差、遠景樹數與呼叫數。正式接入後須移除測試頁的重複分流注入。

```sh
D=$(mktemp -d)
npm install --prefix "$D" playwright-core@1.66.0 three@0.128.0
export NODE_PATH="$D/node_modules"
node map/dev/assets_src/trees/impostor.mjs
node map/dev/assets_src/trees/impostor.mjs --check "$D/views"
```
