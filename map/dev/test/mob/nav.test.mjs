// T116。以可控時鐘驗證分幀、主控權與無法直達時的落點。
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const source=readFileSync(new URL('../../combat/combat.js',import.meta.url),'utf8')
const code=source.slice(source.indexOf('function chaseClear('),source.indexOf('function tryAimTurn('))
function fixture(){
 let t=0,calls=0
 const world={
  L:(a,b,u)=>a+(b-a)*u,STEP:.6,walkNear(){},mobSupport:()=>0,gridH:()=>0,
  blocked:(x,y)=>Math.abs(x-4)<.3,slopeAt:()=>0,waterAt:()=>-2,
  mobFree(x,y){calls++;return !world.blocked(x,y)},
  performance:{now(){return t+=.02}}
 }
 const api=runInNewContext(code+';({navFollow,navTick,navQueue,detour})',world)
 const m={X:0,Y:0,cb:{st:'chase'}}
 function drain(){
  let n=0
  while(api.navQueue.length){api.navTick();assert.ok(++n<200)}
  return Array.from(m.cb.route.points)
 }
 return {world,m,api,drain,calls:()=>calls}
}
test('封閉長牆走到最近可達格，分幀後沿用路線；玩家移動才換目標',()=>{
 const {m,api,drain}=fixture()
 api.navFollow(m,8,0,.03)
 api.navTick()
 assert.ok(m.cb.route.job)
 assert.deepEqual(drain(),[3.5,0])
 const cached=m.cb.route
 api.navFollow(m,8.2,0,.03)
 assert.equal(cached,m.cb.route)
 api.navFollow(m,8,2,.03)
 assert.notEqual(cached,m.cb.route)
 assert.deepEqual(drain().slice(-2),[3.5,2])
})
test('主控權轉移時取消排隊，不再查碰撞；下一隻能沿用工作區',()=>{
 const {m,api,drain,calls}=fixture()
 api.navFollow(m,8,0,.03)
 api.navTick()
 const n=calls()
 m.net={follow:true}
 api.navTick()
 assert.equal(calls(),n)
 assert.equal(api.navQueue.length,0)
 m.net.follow=false;m.cb.route=null
 api.navFollow(m,2,0,.03)
 assert.deepEqual(drain(),[2,0])
})
test('陡坡與深水均不可抄近路，通道變更後重算',()=>{
 for(const key of ['slopeAt','waterAt']){
  const {m,world,api,drain}=fixture()
  world.blocked=()=>false
  api.navFollow(m,8,0,.03)
  assert.deepEqual(drain(),[8,0])
  world[key]=(x,y)=>Math.abs(x-4)<.3&&Math.abs(y)<2?1:0
  api.navFollow(m,8,0,.4)
  const path=drain()
  assert.ok(path.some((p,i)=>i%2&&Math.abs(p)>=2))
  assert.deepEqual(path.slice(-2),[8,0])
 }
})
test('中線剛露出牆角但身體轉不過去時繼續走原路點',()=>{
 const {m,world,api,drain}=fixture()
 api.navFollow(m,7,0,.03)
 drain()
 const target={X:7,Y:0}
 world.blocked=()=>false
 world.mobFree=()=>false
 assert.equal(api.detour(m,target,7,.03),true)
 assert.equal(m.cb.vx1,3.5)
 world.mobFree=()=>true
 assert.equal(api.detour(m,target,7,.03),false)
 assert.equal(m.cb.route,null)
})
