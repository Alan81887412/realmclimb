import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { questRecap } from './quest_ui.mjs'
import { createQuestEngine } from './quest.mjs'
const data = JSON.parse(readFileSync(new URL('./quests_act1.json', import.meta.url)))
for (const option of [0, 1])
  test('從伊蓮到照護廊，選項 ' + option, () => {
    const events = [],
      store = new Map()
    const load = () =>
      createQuestEngine(data, {
        storage: { getItem: (k) => store.get(k), setItem: (k, v) => store.set(k, v) },
        onEvent: (e) => events.push(e),
      })
    let q = load()
    const talk = (id) => {
      assert.ok(q.talk(id), id)
      assert.ok(q.confirm(option))
    }
    const use = (id) => {
      assert.ok(q.interact(id), id)
      if (q.view().dialog) assert.ok(q.confirm(option))
    }
    assert.equal(q.kill('lynx'), false)
    assert.ok(q.talk('elaine'))
    assert.ok(q.cancel())
    assert.equal(q.view().step, 0)
    talk('elaine')
    talk('lumi')
    talk('gavin')
    use('S5')
    talk('elaine')
    talk('lumi')
    use('S5')
    assert.ok(!q.enter(0, 0))
    assert.ok(q.enter(382, 214))
    use('nest')
    use('post')
    talk('kyle')
    talk('maud')
    use('TP1')
    assert.ok(q.enter(610, 365))
    q.tide('high')
    assert.ok(!q.interact('ST1'))
    q.tide('low')
    assert.ok(q.interact('ST1'))
    q.tide('mid')
    assert.ok(!q.confirm(option))
    q.tide('low')
    use('ST1')
    talk('bort')
    use('L2')
    use('L2')
    use('L2')
    q = load()
    assert.equal(q.view().count, 2)
    assert.ok(q.interact('L2'))
    q = load()
    q.sync()
    assert.ok(q.view().dialog.required)
    assert.ok(!q.cancel())
    assert.ok(!q.confirm())
    assert.ok(q.confirm(option))
    assert.ok(!q.kill('wolf'))
    assert.ok(q.kill('lynx'))
    assert.ok(!q.kill('lynx'))
    q = load()
    q.sync()
    assert.equal(q.view().marker.target, 'north')
    assert.match(q.view().objective, /露米.*北門.*報信/)
    assert.ok(!q.talk('selene'))
    assert.ok(!q.enter(575, 331))
    assert.ok(q.enter(575, 320))
    q = load()
    assert.equal(q.view().marker.target, 'selene')
    assert.ok(q.talk('selene'))
    assert.match(q.view().dialog.lines[0], option ? /半句/ : /一字不漏/)
    assert.match(q.view().dialog.lines[1], /露米已經扶蓋文回來/)
    assert.ok(q.confirm())
    q = load()
    q.sync()
    assert.ok(!q.talk('selene'))
    assert.deepEqual(q.view().completed, ['01', '02', '03', '04'])
    assert.equal(q.view().marker, null)
    assert.equal(q.view().flags.reply, option ? 'partial' : 'clear')
    const { flags } = q.view()
    const recap = id => questRecap(id, data.quests[id], flags).map(([, text]) => text)
    for (const id of ['01', '03', '04']) {
      const step = data.quests[id].steps.find(s => s.choices)
      assert.equal(recap(id)[0], step.choices[option].label)
    }
    assert.match(recap('01')[1], /爐房值夜班/)
    assert.match(recap('02')[1], /朝北連亮三次/)
    assert.match(recap('03')[1], /水返時勿回頭/)
    assert.match(recap('04')[1], option ? /主爐……零件/ : /主爐要換零件/)
    assert.deepEqual(
      events.filter((e) => e.type === 'giveXP').map((e) => e.amount),
      [100, 400, 900, 1300],
    )
    assert.deepEqual(
      events.filter((e) => e.type === 'playEvent' && e.quest === '04').map((e) => e.id),
      [
        'signalNorth',
        'signalFlash',
        'signalFlash',
        'signalFlash',
        'firstLightReply',
        'lynxImpact',
        'gavinInjured',
        'lynxFight',
        'lumiTakesGavin',
        'act1Complete',
      ],
    )
  })
test('自訂資料可以用物品推進，儲存空間不足仍能玩', () => {
  const q = createQuestEngine(
    {
      start: 'a',
      targets: { x: {} },
      quests: { a: { steps: [{ on: 'item', target: 'x', id: 'letter' }], next: null, xp: 1 } },
    },
    {
      storage: {
        getItem() {},
        setItem() {
          throw Error('已滿')
        },
      },
    },
  )
  assert.ok(!q.item('other'))
  assert.ok(q.item('letter'))
  assert.ok(q.view().error)
})

test('損壞或缺章的進度不能跳過任務', () => {
  for (const raw of [
    '{',
    JSON.stringify({ version: 1, quest: null, step: 0, count: 0, flags: {}, completed: ['01'] }),
  ]) {
    const q = createQuestEngine(data, { storage: { getItem: () => raw } })
    assert.ok(q.view().error)
    assert.equal(q.view().marker.id, 'elaine')
  }
})

test('試玩版空巢無戰鬥或傷害評價，唯一戰鬥目標為夜鉤猞', () => {
  const steps = Object.values(data.quests).flatMap((q) => q.steps)
  assert.deepEqual(
    steps.filter((s) => s.on === 'kill').map((s) => s.id),
    ['lynx'],
  )
  const nest = data.quests['02'].steps.find((s) => s.target === 'nest')
  assert.equal(nest.on, 'interact')
  assert.deepEqual(nest.events, ['mailbagRecovered'])
  assert.ok(!nest.choices && !nest.flag)
  for (const step of steps) {
    const point = data.targets[step.target]
    assert.ok(Number.isFinite(point.x) && Number.isFinite(point.y))
  }
})

test('回顧不推測缺漏或無法辨認的選擇', () => {
  for (const flags of [{}, { reply: 'unknown' }]) {
    assert.deepEqual(questRecap('04', data.quests['04'], flags), [['你的選擇', '存檔未記錄這次選擇。']])
  }
})
