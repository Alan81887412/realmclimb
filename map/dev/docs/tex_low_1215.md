# 第一層地圖 · low 貼圖稽核

**建議先替換 17 張底色圖，保留 35 張待確認。** low 出生點的模型請求命中 10 張候選，若全部上傳並保留，可少用 160 MiB。全部候選同時駐留的上限為 272 MiB。近景會按距離載入、卸載，這兩個數字都不能直接從 T16 的單站用量扣除。

只新增 7.48 MiB 的 JPEG 和一份小型索引。若全數請求一次，圖片傳輸量由 18.60 降至 7.48 MiB，減少 11.12 MiB。原圖、模型、幾何、材質參數和遊戲程式均未改動，須接入才會生效。

## 盤點範圍

本版正式模型採拆分式 glTF。共 238 個模型，438 筆材質貼圖資源，419 筆由網格材質引用，另 19 筆未引用，估算為 0。引用者有 52 張長邊 ≥2048。完整 [逐圖 JSON](../assets_src/tex/tex_low.json) 列出模型、圖片位置、材質索引和名稱、用途、尺寸、編碼、雜湊及估計用量。模型與原圖以 map/ 為基準，low 欄相對於模型所在的 m/，容量以 byte 為單位。

- [載入快照](../assets_src/tex/routes.json) 取自正式 index.html?go&q=low。request 是 Chromium 取得模型描述檔的成功回應，lazy 是 __v6.LAZY 登記的可達近景。兩者可重疊，僅計同一路徑一次。
- look 包含 cc.js 可選髮型與男女底模，fallback 是 oldhero 或創角失敗時的 g/hero.json。兩個底模描述檔都會用於動作轉換，實際只會為選中外觀解碼貼圖。未把非模型的碰撞、五官資料、介面圖及獨立地形圖算進來。
- 外部 JPEG、EXT_texture_webp 指向的 .bin、bufferView 中的 JPEG 都從材質追到實際圖片。base 為底色，normal 為法線，other 的具體用途見 slot。未命名材質以模型內編號表示。每個模型內同一 texture 被多個材質使用只算一次。
- 顯存用未壓縮 RGBA8，按 sampler 的 minFilter 決定是否逐層加到 1×1。2048² 約 21.33 MiB，1024² 約 5.33 MiB，每張省 16 MiB。估算不含創角畫布、驅動開銷或 CPU 副本。

## 逐檔替換

保留原色彩設定，僅以 Lanczos 將寬高各減半，JPEG 品質 92、4:4:4。最後一欄是重新解碼後與壓縮前縮圖的最大單色頻道 RMS 誤差（0–255）。它只能衡量再壓縮，近景是否清楚仍需美術檢閱。

| 原圖 | low 替換檔 | 原圖 → low KiB | 估省 MiB | RMS |
|---|---|---:|---:|---:|
| m/A21An_0.jpg | m/low/A21An_0_7831d2d22497.jpg | 1254.9 → 521.4 | 16.00 | 2.77 |
| m/A21Bn_0.jpg | m/low/A21Bn_0_2edd0b618969.jpg | 1307.8 → 509.5 | 16.00 | 2.83 |
| m/A21Cn_0.jpg | m/low/A21Cn_0_68fce2e24095.jpg | 1207.4 → 463.8 | 16.00 | 2.71 |
| m/A23n_0.jpg | m/low/A23n_0_a5e579184ddb.jpg | 1269.3 → 534.6 | 16.00 | 2.82 |
| m/BR1n_0.jpg | m/low/BR1n_0_b15d0af5107a.jpg | 855.4 → 341.4 | 16.00 | 2.04 |
| m/DK1n_0.jpg | m/low/DK1n_0_1854f7c6770b.jpg | 745.0 → 283.8 | 16.00 | 1.83 |
| m/FRc_0.jpg | m/low/FRc_0_33c1a2ab41c6.jpg | 950.9 → 419.2 | 16.00 | 2.37 |
| m/LB1n_0.jpg | m/low/LB1n_0_61201ccf9cd7.jpg | 1107.0 → 417.9 | 16.00 | 2.59 |
| m/LP1n_0.jpg | m/low/LP1n_0_fcff2ef0aeea.jpg | 1237.0 → 464.7 | 16.00 | 2.71 |
| m/OB1n_0.jpg | m/low/OB1n_0_f3f9805d41d8.jpg | 1231.2 → 504.5 | 16.00 | 2.73 |
| m/OT1n_0.jpg | m/low/OT1n_0_7db8453e3a77.jpg | 1056.4 → 437.9 | 16.00 | 2.42 |
| m/P4n_0.jpg | m/low/P4n_0_c7ea04bd1550.jpg | 1369.0 → 518.5 | 16.00 | 2.84 |
| m/SG1n_0.jpg | m/low/SG1n_0_21193acfc393.jpg | 1099.4 → 421.1 | 16.00 | 2.59 |
| m/TAc_0.jpg | m/low/TAc_0_1ebb9a71d276.jpg | 762.1 → 402.6 | 16.00 | 2.77 |
| m/TW1n_0.jpg | m/low/TW1n_0_ac0694f93efe.jpg | 1175.7 → 471.0 | 16.00 | 2.73 |
| m/W3_0.jpg | m/low/W3_0_1fa77ffdf968.jpg | 1329.5 → 517.1 | 16.00 | 3.05 |
| m/WL1n_0.jpg | m/low/WL1n_0_ae6d2de0ef62.jpg | 1091.9 → 430.3 | 16.00 | 2.71 |

## 保留原尺寸，待 Claude 決定

以下皆為 2048²，這輪每張節省 0 MiB。招牌類按建築用途保守標記，並非確認每張均有可讀文字。創角底模會重繪五官及遮罩，法線若要縮小需另驗證向量重正規化、光照及接縫。

| 模型 | 圖片編號與用途 | 原因 |
|---|---|---|
| cc/base_f.json | 0 · normalTexture | 角色臉部、創角遮罩或生物細節 |
| cc/base_f.json | 1 · baseColorTexture | 角色臉部、創角遮罩或生物細節 |
| cc/base_f.json | 2 · metallicRoughnessTexture | 角色臉部、創角遮罩或生物細節 |
| cc/base_m.json | 0 · normalTexture | 角色臉部、創角遮罩或生物細節 |
| cc/base_m.json | 1 · baseColorTexture | 角色臉部、創角遮罩或生物細節 |
| cc/base_m.json | 2 · metallicRoughnessTexture | 角色臉部、創角遮罩或生物細節 |
| m/A07n.json | 0 · baseColorTexture | 公共建築、店面或攤位可能有招牌、徽記或文字 |
| m/A07n.json | 1 · normalTexture | 近景法線 |
| m/A08n.json | 0 · baseColorTexture | 公共建築、店面或攤位可能有招牌、徽記或文字 |
| m/A08n.json | 1 · normalTexture | 近景法線 |
| m/A09n.json | 0 · baseColorTexture | 公共建築、店面或攤位可能有招牌、徽記或文字 |
| m/A09n.json | 1 · normalTexture | 近景法線 |
| m/A10n.json | 0 · baseColorTexture | 公共建築、店面或攤位可能有招牌、徽記或文字 |
| m/A10n.json | 1 · normalTexture | 近景法線 |
| m/A13n.json | 0 · baseColorTexture | 公共建築、店面或攤位可能有招牌、徽記或文字 |
| m/A13n.json | 1 · normalTexture | 近景法線 |
| m/A14n.json | 0 · baseColorTexture | 公共建築、店面或攤位可能有招牌、徽記或文字 |
| m/A14n.json | 1 · normalTexture | 近景法線 |
| m/A14n.json | 2 · baseColorTexture | 公共建築、店面或攤位可能有招牌、徽記或文字 |
| m/A14n.json | 3 · normalTexture | 近景法線 |
| m/A15n.json | 0 · baseColorTexture | 公共建築、店面或攤位可能有招牌、徽記或文字 |
| m/A15n.json | 1 · normalTexture | 近景法線 |
| m/A16n.json | 0 · baseColorTexture | 公共建築、店面或攤位可能有招牌、徽記或文字 |
| m/A16n.json | 1 · normalTexture | 近景法線 |
| m/A17n.json | 0 · baseColorTexture | 公共建築、店面或攤位可能有招牌、徽記或文字 |
| m/A17n.json | 1 · normalTexture | 近景法線 |
| m/A18.json | 0 · baseColorTexture | 公共建築、店面或攤位可能有招牌、徽記或文字 |
| m/A23n.json | 1 · normalTexture | 近景法線 |
| m/A24an.json | 0 · baseColorTexture | 公共建築、店面或攤位可能有招牌、徽記或文字 |
| m/A24bn.json | 0 · baseColorTexture | 公共建築、店面或攤位可能有招牌、徽記或文字 |
| m/A24cn.json | 0 · baseColorTexture | 公共建築、店面或攤位可能有招牌、徽記或文字 |
| m/FRc.json | 1 · normalTexture | 近景法線 |
| m/SC1n.json | 0 · baseColorTexture | 稻草人的臉部細節 |
| m/ST1n.json | 0 · baseColorTexture | 任務石碑刻紋 |
| m/TAc.json | 1 · normalTexture | 近景法線 |

## 給 Claude 的接入方式

1. 發布 m/low/ 的索引和圖片。只在啟動畫質 QN 為 low 時讀取一次 [index.json](../../m/low/index.json)，索引取不到就用空表。索引是模型路徑 → image 編號 → 相對於 m/ 的 URI。不要在遊戲內載入完整稽核清單。
2. mdl(n) 與 loadGLB(f) 都要接。前者解析文字後以 m/ 加檔名查表，後者用 f。兩者都在原 gate 內、loader.parse 之前換圖，保留原始描述供回退。BR1n、DK1n、TW1n、WL1n 走 loadGLB，只改 mdl 會漏掉它們。

```js
// file 例如 m/WL1n.json。保持原本 m/ 解析基底，不能把幾何路徑改到 low/。
function lowDoc(file, doc, table) {
  const edit = table[file]
  if (!edit) return doc
  const images = doc.images.map((im, i) => edit[i] ? {...im, uri: edit[i]} : im)
  return {...doc, images}
}
```

3. 只在替換版解析失敗時用原描述重試一次，成功或失敗都結束 Promise。不要從 gate 內再呼叫受 gate 控制的載入函式。中高畫質略過索引與替換。MREG 按模型名快取，建議先存畫質設定、重載地圖生效，避免同時保留兩套貼圖。
4. 合入前比較近景與切換 LOD 的樹葉、木紋、城牆石縫和信號柱。覆核後可在索引移除單一模型，或調整 build.py 的 REVIEW 與核准清單後重建。用網路面板確認成功路徑只抓 low 圖，再跑 T16 比較實際駐留用量。

## 重跑

Python 3.10+ 搭配 Pillow（需支援 JPEG 與 WebP）。一般離線重建只需第二行。更新載入範圍或做解碼驗證時，另需 smoke.py 的 Chromium、Playwright 與 three@0.128.0。

```sh
python3 map/dev/assets_src/tex/probe.py
python3 map/dev/assets_src/tex/build.py
python3 map/dev/assets_src/tex/probe.py --verify
```

probe.py --verify 用 r128 逐一解析索引內的模型，驗證每個材質槽的尺寸。另給每個模型一張損壞圖片，確認原描述回退後所有槽都恢復原尺寸。成功替換與故障回退各跑一次。未替換的雜湊檔不會自動刪除，發布時以索引清單為準。
