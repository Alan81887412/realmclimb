import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {MON, MOVES, MON_BASE_LV} from '../../../../js/core.js'
import {deerClips} from '../../animation/deer.mjs'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
test('野鹿數值與本體一致，戰鬥動作齊全', () => {
  const src = read('../../combat/combat.js')
  const start = src.indexOf('const MOBCB=')
  const c = runInNewContext(src.slice(start, src.indexOf('const ang=a=>',start)) + ';MOBCB.deer')
  assert.equal(c.lv, MON_BASE_LV.deer)
  assert.equal(c.timid, MON.deer.temper === 'timid')
  // 12-18 試玩版：生命 ×2、攻擊 ×1.25、防禦 1.25（combat.js MOB_K），其餘照本體
  assert.equal(c.hp, Math.round(MON.deer.hp * 2))
  assert.equal(c.dmg, Math.round(MON.deer.dmg * 1.25))
  assert.equal(c.def, 1.25)
  for (const key of ['speed','aggro','orbit']) assert.equal(c[key], MON.deer[key])
  assert.ok(Math.abs(c.body - MON.deer.size * MON.deer.body) < 1e-6)
  const combat = JSON.parse(read('../../../c/deer_combat.json'))
  assert.deepEqual(Object.keys(c.moves), MON.deer.moves)
  for (const [id,m] of Object.entries(c.moves)) {
    for (const key of Object.keys(m)) {
      // off 是實驗室片頭的靜止時間。
      if (key !== 'clip' && key !== 'off') assert.equal(m[key], MOVES[id][key], id+' '+key)
    }
    assert.ok(combat[m.clip])
  }
  for (const name of [c.hitL,c.hitH,...c.death]) assert.ok(combat[name])
})

test('野鹿 Meshy 移除縮放，Sprint 消去根位移且不污染原檔', () => {
  const source = JSON.parse(read('../../../c/deer_meshy.json'))
  const clips = deerClips(source, .92772384)
  for (const name of ['D_fawn_idle02','D_fawn_idle03','D_fawn_walk02','D_horse_Sprint','D_cattle_alert']) {
    assert.ok(clips[name].tracks.every(t => !t.name.endsWith('.scale')))
  }
  const root = clip => clip.tracks.find(t => t.name === 'root.position').values
  const before = root(source.D_horse_Sprint), after = root(clips.D_horse_Sprint)
  assert.ok(before.at(-1)-before[2] > 4)
  for (let i=0;i<3;i++) assert.ok(Math.abs(after[i]-after.at(i-3)) < 1e-5)
  assert.ok(root(source.D_fawn_idle02)[1]-root(clips.D_fawn_idle02)[1] > .14)
})
