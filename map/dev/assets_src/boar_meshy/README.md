# 野豬 Meshy 動作（12-14 23:19 製作人下載）
- 來源：Meshy「Ironfang Boar」（遊戲目前的野豬模型）套動物庫動作，`glb2clips.py`（在 wolf_meshy/）轉出，片段名加 `B_` 前綴。
- **骨架與 `map/g/boar.json` 完全相同**（37 骨、名稱與靜止位置一致，位移差 0），可直接播放。
- Meshy 沒有野豬專屬動作，製作人選了狗與狼的動作；沒有衝撞、頂擊或其他用頭頂的攻擊。
- 片段（秒）：
  - 狗：B_dog_idle1 待機04（7.0）、B_dog_walk 散步（0.667）、B_dog_run 奔跑（0.367）、B_dog_chigouliang 吃飯（4.167）
  - 狼：B_wolf_idle 待機01（1.667）、B_wolf_idle_fight 待機02（1.333）、B_wolf_walk_forward 走路02（1.2）、B_wolf_walk_fight_forward 走路01（1.2）、B_wolf_run_fight_forward 戰鬥奔跑向前（0.433）、B_wolf_dead 死亡（1.267，root 有位移）
