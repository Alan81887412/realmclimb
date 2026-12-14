# rebuild/ 資料夾：給 Codex（Astra）的說明

這個資料夾是「從零重做第一幕」的工作區。在這裡，以下規則優先於根目錄 AGENTS.md：

- 需求寫在 `rebuild/BRIEF.md`，請先讀完再動手。
- 你是 `rebuild/` 的主要開發者。程式寫在 `rebuild/game/`，進度記在 `rebuild/PROGRESS.md`。
- 引擎、物理、碰撞、動作系統全部由你決定：
  - 不必用 three.js r128，也可以用 Rapier 等物理函式庫。
  - 唯一限制是能放在 GitHub Pages 當純靜態網頁執行。
- **不要讀、不要複製** `map/index.html` 和 `map/dev/`（那是另一版的實作，這次要比較的就是兩種做法）。
- 不要修改 `rebuild/` 以外的任何檔案。不要合併進 main，也不要改 GitHub 設定。
- 遊戲規則與數值照根目錄 `js/`（遊戲本體 0.8 版）。
- 程式註解與文件用繁體中文。
