// T147。g 是 assets/audio/audio-index.json 的 sounds 鍵，n 是從 0 起算的片段。
// 換成單檔時整列改為 { file: 'talent.ogg', vol: 0.8, gap: 0.4 }，路徑相對 assets/audio/；'~/' 開頭相對 map/。
// pick：同一事件的幾個版本，依 w 權重隨機挑一個。
// gap、delay、offset、duration、fade 均為秒。主音和疊音共用事件間隔。
const knock = { file: '~/sfx/mail_knock.mp3', vol: .55, rj: .03 }
export const cues = {
  // 12-17 製作人 ElevenLabs 生成、選定（map/sfx/，Claude 後製：高通 80 Hz、2:1 壓縮、峰值 −2 dB）：
  // 突進斬：起步播破風（第 4 版），砍中才播斬擊（第 2 版為主 7 成、第 4 版 3 成，連續衝刺不會每下同一聲）
  dashWhoosh: { file: '~/sfx/dash_whoosh.mp3', vol: .8, gap: .18 },
  dashHit: { gap: .12, pick: [{ file: '~/sfx/dash_hit_a.mp3', vol: .95, w: 7 }, { file: '~/sfx/dash_hit_b.mp3', vol: .9, w: 3 }] },
  // 傳送卷軸：讀條開始播施放（第 4 版），讀到 0.71 秒播出發（第 4 版，最響處 0.79 秒正好落在讀條滿 1.5 秒、人消失）；讀條被打斷就收掉
  tpCast: { file: '~/sfx/tp_cast.mp3', vol: .8, gap: .5 },
  tpGo: { file: '~/sfx/tp_go.mp3', vol: .9, gap: .5 },
  // 12-17 學技能（天賦球）：製作人 ElevenLabs 生成、直接指定用這版（魔法吸收＋上揚閃光＋收尾鈴聲）
  talent: { file: '~/sfx/talent.mp3', vol: .9, gap: .35 },
  // 12-17 萊特岬點燈（製作人 ElevenLabs 生成，Claude 分析後挑）：
  // 信號燈閃亮＝第 2 版（低頻悶響＋火焰鼓起來撐約 0.6 秒再收，最像「燈火一亮」）；遠岸回光＝第 3 版（四版裡唯一有低沉共鳴長音、尾巴最長，其他三版只有高頻沙沙聲）
  // 後製：高通 60／40 Hz（保留低頻悶響）、2:1 壓縮、響度對齊傳送音（約 −16～−20 LUFS）
  lampFlash: { file: '~/sfx/lamp_flash.mp3', vol: .9, gap: .3 },
  lampReply: { file: '~/sfx/lamp_reply.mp3', vol: .95, gap: 1 },
  // 12-17 19:00 製作人 ElevenLabs 生成（Claude 分析後確認）：
  // 劍砍中野獸＝第 4 版、第 3 版輪流（兩版低頻肉感最多；第 3 版原本「刷」之後 0.16 秒才「砰」，剪掉開頭 50 ms 讓打擊感不延遲）
  beastHit: { gap: .04, cycle: true, pick: [{ file: '~/sfx/beast_hit_a.mp3', vol: .8 }, { file: '~/sfx/beast_hit_b.mp3', vol: .8 }] },
  // 夜鉤猞現身咆哮＝第 2 版（低頻占 35%，四版裡最厚重；咆哮最響在 0.5 秒，對峙結束一撲上來就到）。覆蓋音效庫的 growl/tiger/roar
  'growl/tiger/roar': { file: '~/sfx/lynx_roar.mp3', vol: .9, gap: 3 },
  // 灰狼撲咬＝第 2 版（從低吼直接接咬合，吼聲最長、最有壓迫感）。灰狼出招預備時播
  wolfBite: { file: '~/sfx/wolf_bite.mp3', vol: .75, gap: .8 },
  // 12-17 21:00 第二批（製作人 ElevenLabs，製作人指定 OK 的版本，隨機播）：
  // 普通揮劍＝#1、#4；重揮劍＝#1、#3（#3 原本晚 0.1 秒才出聲，已剪掉開頭靜音）。覆蓋音效庫的 swing、swing/strong（技能共用揮劍聲也一起換新）
  swing: { gap: .06, pick: [{ file: '~/sfx/swing_a.mp3', vol: .55 }, { file: '~/sfx/swing_b.mp3', vol: .55 }] },
  'swing/strong': { gap: .08, pick: [{ file: '~/sfx/swingh_a.mp3', vol: .56 }, { file: '~/sfx/swingh_b.mp3', vol: .56 }] },
  // 飛撲只留低一些的破風，不佔用主角重揮的間隔。礦鎬拿收用背帶摩擦聲。
  beastLeap: { file: '~/sfx/dash_whoosh.mp3', rate: .76, vol: .55, gap: .12 },
  pickHandle: { g: 'cloth', n: 1, vol: .75, gap: .25 },
  // 拔劍＝#1、#2；收劍＝#1、#3（原本沒有聲音）。拔劍開始、收劍開始各播一次
  swordDraw: { gap: .4, pick: [{ file: '~/sfx/draw_a.mp3', vol: .6 }, { file: '~/sfx/draw_b.mp3', vol: .6 }] },
  swordSheathe: { gap: .4, pick: [{ file: '~/sfx/sheathe_a.mp3', vol: .6 }, { file: '~/sfx/sheathe_b.mp3', vol: .6 }] },
  // 野獸倒下＝#1（原本是擊殺提示的叮咚聲）
  beastDown: { file: '~/sfx/beast_down.mp3', vol: .8, gap: .15 },
  // 野豬衝撞＝四版隨機（四版長度、音色接近，製作人選不出來；輪流隨機反而不會每次一樣）
  boarCharge: { gap: .5, pick: [1, 2, 3, 4].map(i => ({ file: `~/sfx/boar_charge_${i}.mp3`, vol: .8 })) },
  // 12-17 21:00 最後一批（製作人 ElevenLabs，製作人指定版本）：
  // 石板腳步＝#2、木橋腳步＝#4：3 秒素材實際各 5 步，切成 5 個單步（每步 0.36 秒、尾端淡出），響度對齊草地腳步，隨機播＋音高音量微抖。
  // 覆蓋音效庫的 step/stone（艾柏城石板）、step/plank（木橋、棧道）
  'step/stone': { gap: .08, pick: [1, 2, 3, 4, 5].map(i => ({ file: `~/sfx/step_stone_${i}.mp3`, vol: .42, rj: .05, vj: .12 })) },
  'step/plank': { gap: .08, pick: [1, 2, 3, 4, 5].map(i => ({ file: `~/sfx/step_plank_${i}.mp3`, vol: .45, rj: .05, vj: .12 })) },
  // 敲舊郵筒＝#2（空心鐵皮的悶響；原檔很小聲，已拉到和其他音效一致），主線敲三下、每下間隔 0.45 秒
  mailKnock: { ...knock, gap: .3, layers: [.45, .9].map(delay => ({ ...knock, delay })) },
  // 觀測台被夜鉤猞撞斷＝#4（木頭斷裂＋倒塌，1.4 秒）
  obsBreak: { file: '~/sfx/obs_break.mp3', vol: .95, gap: 2 },
  // 12-17 製作人選的介面音（ElevenLabs 做不準音高的，改用 Claude 程式合成）：
  // 組隊邀請＝ElevenLabs 豎琴撥弦第 2 版（D4、G4 兩音，製作人生成）；有人入隊＝合成木琴兩個上行音（C5→G5）；低潮到了＝合成退水聲＋豎琴三個下行音（G5→E5→C5）
  partyInvite: { file: '~/sfx/party_invite.mp3', vol: .9, gap: 1 },
  partyJoin: { file: '~/sfx/party_join.mp3', vol: .9, gap: 1 },
  lowTide: { file: '~/sfx/low_tide.mp3', vol: .9, gap: 2 },
  risingTide: { file: 'amb-lap-wave.mp3', offset: 8.25, duration: 3.6, fade: .38, vol: .68, gap: 4 },
  qpot: { g: 'drink-a', n: 0, rate: 1.38, vol: .74, gap: .4 },
  potion: { g: 'drink-a', n: 1, rate: .86, vol: .75, gap: .6 },
  forge: { g: 'forge-z', n: 0, vol: .72, gap: .55 },
  bagReturn: { g: 'coin', vol: .88, gap: .3 },
  panelOpen: { g: 'ui-open', vol: .68, gap: .12, layers: [{ g: 'ui-click', vol: .21 }] },
  panelClose: { g: 'ui-close', vol: .68, gap: .12, layers: [{ g: 'ui-click', vol: .18 }] },
  heroDown: { g: 'jingle-fall', vol: .84, gap: 2 },
}
