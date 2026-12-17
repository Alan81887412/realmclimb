# T179　Pages 離線檢查

從根目錄執行 `node map/dev/test/pages.mjs`。新增檔案先加入 Git 索引，內容取自工作樹。更新素材後執行 `python map/dev/build/stamp.py`，戰鬥區塊用 `python map/dev/combat/inject.py --check` 核對。掃描已列入 `python map/dev/test/run_all.py --quick`，也會在完整回歸執行。

## 範圍與結果

依 Pages 發布目錄解析五個 HTML 入口、樣式、模組與 importmap，對照 Git 路徑大小寫。展開目前的模型清單、音效索引與 cues、頭髮、載入圖片、地表與植被等動態規則。新增拼接網址的寫法時，須同步補掃描規則。外站、任意執行期輸入與伺服器實際回應不在離線驗證範圍。

| 修正後 | 站內檔案去重 | 帶版本網址去重 | 模型版本表 | glTF | HQX | cues |
|---|---:|---:|---:|---:|---:|---:|
| main c308207 基線 | 1770 | 110 | 1351 | 323 | 9 款兩級 | 52 |
| 加入 claude-v02 4ce88a2 | 1771 | 111 | 1351 | 323 | 9 款兩級 | 52 |

兩輪正式遊戲均無缺檔或大小寫錯誤。後一輪多了 T177 進場描述包，逐項對照原始 JSON 及版本鍵。金環、設定 CSS、轉碼 Worker、男女披肩資料五處原本無法按內容驗章，已改自動更新，並追蹤 Worker 內的 JS 與 WASM。此風險無法證明玩家曾收到混版。

以下五條依賴未隨正式遊戲發布。直接開啟 lab 頁面仍需自行提供本機素材。

- 假登入用 `test/fake-supabase/client.js`
- `dev/lab/three/build/three.module.js` 和 `dev/lab/three/examples/jsm/loaders/GLTFLoader.js`
- `dev/lab/assets/ibex_rig_2k.glb` 和 `dev/lab/assets/hero_m_rig_2k.glb`

## MIME 風險

| 副檔名與數量（整合後） | 預期或可接受的回應類型 |
|---|---|
| mjs 72、js 34 | text/javascript 或 application/javascript，模組會嚴格檢查 |
| json 395 | application/json，尤其 npc_talk.json 的 JSON 模組 |
| bin 348、dat 2 | application/octet-stream |
| jpg 524、png 35 | image/jpeg、image/png |
| mp3 154、ogg 0 | audio/mpeg、audio/ogg |
| wasm 2 | application/wasm，披肩使用位元組讀取，Basis 支援二進位回退 |
| ktx2 190、glb 1 | image/ktx2、model/gltf-binary，亦可讀二進位 |
| woff2 1、css 7、html 5、md 1 | font/woff2、text/css、text/html、文字讀取 |

未發現副檔名或已檢查的檔頭異常。離線 Node 測試以 application/wasm 和 application/octet-stream 分別載入實際 Basis 模組與 KTX2，均成功轉碼。若 Pages 將模組回傳為純文字、二進位或 HTML，仍會被瀏覽器阻擋。

## 回歸

整合後 quick 的七個離線步驟通過，包括戰鬥同步、Pages、版本章與四組 Node（86、16、43、31）。未執行伺服器及瀏覽器步驟。在暫存複本分別植入模組與圖片大小寫錯誤、錯版金環、缺字型、錯接高模底色、缺音效、HTML 偽裝 JPEG，掃描均報錯並以非零狀態結束。
