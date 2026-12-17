import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const src=readFileSync(new URL('../../combat/combat.js',import.meta.url),'utf8')
const code=src.slice(src.indexOf('const mapBlocked='),src.indexOf('function wildCover('))

test('空地快篩包含跨格的身體兩側、樹幹、行人與非圓形物件',()=>{
 const COLS=new Map(),WALKERS=[]
 const clear=new Function('COLS','WALKERS','CELL','PR','blocked',code+';return clearMobArea')(COLS,WALKERS,8,.35,()=>false)
 const x=7.9,y=7.9,r=1.7
 assert.ok(clear(x,y,r))
 for(const obj of [{tree:1},{circle:1},{mesh:1},{}]){
  COLS.set(1001,[{x:8.1,y:8.1,r:.1,...obj}])
  assert.equal(clear(x,y,r),false)
 }
 COLS.set(1001,[{tree:1,x:14,y:14,r:.1}])
 assert.ok(clear(x,y,r))
 WALKERS.push({X:x+r+.79,Y:y})
 assert.equal(clear(x,y,r),false)
 WALKERS[0].X+=1
 assert.ok(clear(x,y,r))
})
