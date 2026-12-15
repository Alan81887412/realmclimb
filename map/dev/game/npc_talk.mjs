// 閒聊輪次只留在本頁。任務狀態由呼叫端提供，不寫角色存檔。
import people from './npc_talk.json' with { type: 'json' }

const turns = new Map()
const roster = (id) => (Object.hasOwn(people, id) ? people[id] : null)
export function greeting(npcId) {
  return roster(npcId)?.greeting ?? ''
}

export function pick(npcId, state = {}) {
  const npc = roster(npcId)
  if (!npc || state.dialog || (state.marker?.on === 'talk' && state.marker.id === npcId)) return null
  const progress = state.completed?.length ?? (state.quest === null ? 4 : Number(state.quest || 1) - 1)
  // 每一階段先說當下的事，再回到日常。看過石碑才把潮路話題放在最前面。
  const phase = [0, 1, 2, 3, 4].includes(progress) ? progress : 0
  const pools = [
    [0, 1],
    [2, 0, 1],
    [3, 0, 1],
    [3, 2, 1, 0],
    [4, 0, 1],
  ]
  const pool = pools[phase]
  const last = turns.get(npcId)
  let i = last?.phase === phase ? (last.i + 1) % pool.length : 0
  if (last?.line === pool[i]) i = (i + 1) % pool.length
  turns.set(npcId, { phase, i, line: pool[i] })
  return npc.lines[pool[i]]
}
