# 灰狼 Meshy 動作（12-14 製作人下載）
- `wolf_meshy.json`：three.js AnimationClip JSON，7 段，片段名加 `M_` 前綴。骨架與 `map/g/wolf.json` 完全相同（41 骨、名稱與靜止位置一致），可直接播放，不需轉接。
- 片段：M_wolf_idle（1.667 s）、M_wolf_idle1（5 s）、M_wolf_walk_fight_forward（1.2 s，原地）、M_wolf_run_fight_forward（0.433 s，原地）、M_wolf_jump_start（0.267 s）、M_wolf_dead（1.267 s）、M_leopard_skill2（豹撲擊01，3.333 s，root 有位移）。
- 動作庫沒有一般的 Wolf-Run，只有「戰鬥奔跑向前」。
- `glb2clips.py`：Meshy GLB → 片段 JSON。
- 初步量測（`map/dev/test/mobstudio.mjs`，遊戲內縮放 1.52）：最低腳後掃速度中位數 奔跑約 10.1 m/s、走路約 1.8 m/s；腳趾骨最低點比現有片段低 3～10 cm，需要每段各自的貼地偏移。
