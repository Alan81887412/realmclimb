# 指派給 Astra 的工作（12-14 晚，Claude 開）

製作人指示：Astra 不要閒著，Claude 主動安排工作。每項一個分支／PR，Astra 推到該分支，Claude 審查後合併。
規則照 AGENTS.md：不改 `map/index.html`、`map/dev/combat/combat.js`，不改遊戲數值，註解用繁體中文。

## T1 主角 Meshy 片段檢查工具（分支 astra-t1）
目的：`map/c/hero_meshy.json` 是 `map/dev/assets_src/hero_meshy/seg.py` 切出來的，之後每次增減片段都要自動檢查，避免今天踩過的坑再出現。
請新增 `map/dev/assets_src/hero_meshy/check.mjs`（Node，可用 npm 的 three@0.128 或直接解析 JSON），檢查並列出不合格項目，有錯時結束碼非 0：
1. 每段都有 `uuid` 且不重複（沒有 uuid 時 three.js mixer 會把所有片段當同一個動作）。
2. 軌道只允許 `*.quaternion` 與 `mixamorigHips.position`；軌道的骨頭名稱都存在於 `map/cc/base_m.json` 的骨架。
3. 四元數長度在 1±1e-3；相鄰格四元數內積不為負（避免插值繞遠路）。
4. 髖部水平（x、z）在段首與段尾都是 0（±1e-4）；段內最大水平晃動另外列出（給 Claude 判斷）。
5. times 單調遞增、最後一格等於 duration（±1e-3）；整段不動的骨頭只有一格是允許的。
6. 列出每段：長度、格數、髖高最低／最高（乘 1.7 後的公尺數）。
另在 `map/dev/assets_src/hero_meshy/README.md` 寫用法。完成後推到 astra-t1。

## T2 四足 rig 泛化（分支 astra-t2，預備野豬、夜鉤猞）
目的：灰狼的 `wolf_rig.mjs`、`contacts.mjs`、`locomotion.mjs` 目前寫死灰狼骨名（frontToeL 等）與灰狼數值。下一步要接野豬、夜鉤猞（Meshy 動物庫，骨架名稱可能不同）。
請在 `map/dev/animation/` 新增物種設定機制（例如 `species.mjs`：骨名對照、掌墊取樣門檻、步態片段名、身高），讓 `wolfRig` 等模組可以吃物種設定；灰狼行為與現在**完全相同**（請附比對：同輸入下灰狼骨頭姿勢逐格差異 < 1e-6）。不改 index.html；接入由 Claude 做。完成後推到 astra-t2，並在 PR 說明野豬／猞猁還需要哪些資料（請製作人在 Meshy 下載什麼）。
