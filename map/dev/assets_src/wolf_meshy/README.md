# 灰狼 Meshy 動作（12-14 製作人下載）
- `wolf_meshy.json`：three.js AnimationClip JSON，7 段，片段名加 `M_` 前綴。骨架與 `map/g/wolf.json` 完全相同（41 骨、名稱與靜止位置一致），可直接播放，不需轉接。
- 片段：M_wolf_idle（1.667 s）、M_wolf_idle1（5 s）、M_wolf_walk_fight_forward（1.2 s，原地）、M_wolf_run_fight_forward（0.433 s，原地）、M_wolf_jump_start（0.267 s）、M_wolf_dead（1.267 s）、M_leopard_skill2（豹撲擊01，3.333 s，root 有位移）。
- 動作庫沒有一般的 Wolf-Run，只有「戰鬥奔跑向前」。
- `glb2clips.py`：Meshy GLB → 片段 JSON。
- 初步量測（`map/dev/test/mobstudio.mjs`，遊戲內縮放 1.52）：最低腳後掃速度中位數 奔跑約 10.1 m/s、走路約 1.8 m/s；腳趾骨最低點比現有片段低 3～10 cm，需要每段各自的貼地偏移。

## 第二批（12-14 15:18）
- 新增：M_wolf_walk_forward（走路02，一般走路，1.2 s，腳步速度約 1.67 m/s）、M_wolf_alert（3.067 s）、M_wolf_jump_loop（0.467 s，原地）、M_wolf_jump_end（0.667 s，root 只有下降 0.2）、M_leopard_skill_feipu（豹撲擊02「飛撲」，1.1 s）。
- **走路02 前腳趾仰角最大只有 5°**（走路01 是 27～28°）。一般走路優先用走路02；走路01 留作壓低身體的戰鬥接近。
- `toefix.mjs`：量各片段腳趾骨仰角，並可把超過上限的部分壓回（只動趾骨，效果有限）。
- `leapcompose.mjs`：待機→jump_start→jump_loop→jump_end 串成示範用的 M_leap（1.7 s，空中段水平位移寫進 root，只供看姿勢銜接；正式版位移由遊戲控制）。
