// T147。g 是 assets/audio/audio-index.json 的 sounds 鍵，n 是從 0 起算的片段。
// 換成單檔時整列改為 { file: 'talent.ogg', vol: 0.8, gap: 0.4 }，路徑相對 assets/audio/。
// gap、delay、offset、duration、fade 均為秒。主音和疊音共用事件間隔。
export const cues = {
  dashSlash: { g: 'swing-pole', n: 0, rate: 1.14, vol: .76, gap: .18,
    layers: [{ g: 'blade-draw', n: 0, rate: 1.18, vol: .53, delay: .035 }] },
  scroll: { g: 'page', n: 1, vol: .62, gap: .8,
    layers: [{ g: 'arrow-fly', n: 2, rate: .78, vol: .94, delay: .12 }] },
  talent: { g: 'ui-confirm', vol: .92, gap: .35,
    layers: [{ g: 'ui-confirm', rate: 1.5, vol: .82, delay: .14 }] },
  partyInvite: { g: 'invite-k', vol: 1.24, gap: 1 },
  lowTide: { g: 'jingle-sting', rate: 1.05, vol: .61, gap: 2 },
  risingTide: { file: 'amb-lap-wave.mp3', offset: 8.25, duration: 3.6, fade: .38, vol: .68, gap: 4 },
  qpot: { g: 'drink-a', n: 0, rate: 1.38, vol: .74, gap: .4 },
  potion: { g: 'drink-a', n: 1, rate: .86, vol: .75, gap: .6 },
  forge: { g: 'forge-z', n: 0, vol: .72, gap: .55 },
  bagReturn: { g: 'coin', vol: .88, gap: .3 },
  panelOpen: { g: 'ui-open', vol: .68, gap: .12, layers: [{ g: 'ui-click', vol: .21 }] },
  panelClose: { g: 'ui-close', vol: .68, gap: .12, layers: [{ g: 'ui-click', vol: .18 }] },
  heroDown: { g: 'jingle-fall', vol: .84, gap: 2 },
}
