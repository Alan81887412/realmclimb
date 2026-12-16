// T122：presence 在 100 ms 內可合併多次更新。末句沿用 {n,t} 供舊分頁讀取，
// 另外保留前七句。不能直接把歷史陣列重複塞進各句。
const LIMIT = 8
export function chatOutbox() {
  let n = 0
  const recent = []
  return {
    clear() { recent.length = 0 },
    push(t) {
      const line = { n: ++n, t }
      const say = { ...line, q: recent.slice() }
      recent.push(line)
      if (recent.length >= LIMIT) recent.shift()
      return say
    },
  }
}

export function chatSeq(say) {
  return Number.isSafeInteger(say?.n) && say.n > 0 ? say.n : 0
}

// 首次連線或重連先等完整快照。其後的補包、心跳與重複快照只補尚未顯示的句子。
export function receiveChat(remote, base, say, show) {
  if (base == null) return
  remote.sayN = Math.max(remote.sayN, base)
  const end = chatSeq(say)
  if (end <= remote.sayN || typeof say.t !== 'string') return
  function deliver(line) {
    const n = chatSeq(line)
    if (n <= remote.sayN || n <= end - LIMIT || typeof line.t !== 'string') return
    remote.sayN = n
    show(remote, line.t.slice(0, 80))
  }
  if (Array.isArray(say.q)) {
    for (const line of say.q.slice(1 - LIMIT)) if (chatSeq(line) < end) deliver(line)
  }
  deliver(say)
}
