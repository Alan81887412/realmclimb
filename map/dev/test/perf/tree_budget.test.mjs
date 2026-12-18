import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const html=readFileSync(new URL('../../../index.html',import.meta.url),'utf8')
const code=html.slice(html.indexOf('const treeRanks='),html.indexOf('function updTrees()'))
const presets=html.slice(html.indexOf('const QUAL='),html.indexOf("if(trim188==='plants')"))
const QUAL=Function('renderer',presets+';return QUAL')({capabilities:{maxTextureSize:4096}})
const run=Function('QUAL','Q','TREES','trim188',`
 const S1T={fir:'FR'}
 ${code}
 budgetTrees(0,0,3)
 return [closeTree,nearTree,coverScale]
`).bind(null,QUAL)
const forest=Array.from({length:320},(_,i)=>({x:Math.sqrt(i+1)*4,y:0,h:0,s:12,t:'fir'}))
const outer=d=>d+Math.min(7,d*.115)
for(const tier of ['ultra','extreme']){
 const Q=QUAL[tier]
 test(tier+' 淡出也占名額，先畫近樹，遍歷順序無關',()=>{
  const result=run(Q,forest)
  assert.deepEqual(run(Q,[...forest].reverse()),result)
  const [a,b,k]=result
  assert.ok(a>10 && a*1.115<b*.885 && k>=.55 && k<1)
  for(const [i,r] of [a,b].entries()){
   const next=forest[Q.treeSlots[i]].x
   assert.ok(outer(r)<next && outer(r)>next-2e-6)
  }
 })
 test(tier+' 疏林不犧牲距離，非分級樹及高空俯瞰不搶名額',()=>{
  for(const trees of [forest.slice(0,4),forest.map(e=>({...e,t:'dead'})),forest.map(e=>({...e,h:-300}))])
   assert.deepEqual(run(Q,trees),[Q.close,Q.near,1])
  assert.deepEqual(run(Q,forest,'plants'),[Q.close,Q.near,1])
 })
}
test('原本三檔不受影響',()=>{
 for(const q of [QUAL.low,QUAL.mid,QUAL.high])assert.deepEqual(run(q,forest),[q.close,q.near,1])
})
