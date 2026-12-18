import test from 'node:test'
import assert from 'node:assert/strict'
import { levels, meter } from '../../render/frame_guard.mjs'
import { summarize } from '../../render/benchmark.mjs'

const tiers = { extreme:{sm:6144,pr:2.5}, ultra:{sm:4096,pr:2}, high:{sm:3072,pr:1.75} }
function replay(target) {
  const calls = []
  const clock = meter(target,direction=>{calls.push(direction); return true})
  function run(fps,sec) {
    for(let i=0;i<fps*sec;i++)clock.sample(1000/fps)
  }
  return {calls,clock,run}
}
test('4060 Ti 晴天及非同步上限不降，暴雨 74 fps 且 1% low 58 在五秒降一級',()=>{
  for(const [target,fps] of [[100,101],[100,228],[75,76],[75,138],[75,134],[100,100],[75,75]]){
    const {calls,run}=replay(target)
    run(fps,15)
    assert.deepEqual(calls,[])
  }
  const {calls,clock}=replay(75)
  const frames=[]
  for(let s=0;s<5;s++) {
    for(let i=0;i<74;i++) {
      const dt=i===0?1000/58:(1000-1000/58)/73
      assert.equal(calls.length,0)
      frames.push(dt)
      clock.sample(dt)
    }
  }
  const stats=summarize(frames)
  assert.ok(Math.abs(stats.low1-58)<1e-6 && Math.abs(stats.fps-74)<1e-6)
  assert.deepEqual(calls,[1])
})
test('只有 1% low 未達標也要降，等於 50 不降',()=>{
  for(const low of [49,50,51]){
    const {calls,clock}=replay(100)
    const frames=[]
    for(let i=0;i<600;i++) {
      const ms=i%100===0?1000/low:(5000-6*1000/low)/594
      frames.push(ms)
      clock.sample(ms)
    }
    assert.ok(Math.abs(summarize(frames).low1-low)<1e-6)
    assert.deepEqual(calls,low<50?[1]:[])
  }
})
test('瞬間跌落、隱藏中斷、跨統計區間的連續五秒',()=>{
  const {calls,clock,run}=replay(100)
  run(95,4)
  clock.pause()
  run(95,4)
  run(101,2)
  run(99,4)
  assert.deepEqual(calls,[])
  run(99,1)
  assert.deepEqual(calls,[1])
})
test('連續二十秒餘裕才回升，回升後立即失敗要再等四十秒',()=>{
  const {calls,run}=replay(75)
  run(74,5)
  run(76,25)
  run(90,19)
  assert.deepEqual(calls,[1])
  run(90,1)
  run(74,5)
  run(90,39)
  assert.deepEqual(calls,[1,-1,1])
  run(90,1)
  assert.deepEqual(calls,[1,-1,1,-1])
})
test('先效果再解析度，硬體受限時跳過相同階段，不低於高畫質',()=>{
  for(const q of ['extreme','ultra'])for(const dpr of [1,1.75,1.8,2,2.5,3]){
    const list=levels(q,tiers,dpr)
    const floor=Math.min(1.75,dpr)
    assert.deepEqual(list.at(-1),{shadow:3072,ratio:floor,cloud:'high',mirror:false,glow:false})
    for(const [i,v] of list.entries()){
      if(i)assert.notDeepEqual(list[i-1],v)
      if(v.ratio<list[0].ratio)assert.deepEqual({...v,ratio:floor},list.at(-1))
    }
  }
  const limited=levels('extreme',{...tiers,extreme:{sm:4096,pr:2.5}},1)
  assert.deepEqual(limited.map(v=>v.shadow),[4096,4096,4096,4096,4096,3072])
})
test('固定種子重播一千個五秒區間，尾端判斷與 F8 完整排序一致',()=>{
  let seed=192
  const next=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  for(let i=0;i<1000;i++){
    const {clock,calls}=replay(75)
    const frames=[]
    let time=0
    while(time<5000){
      const dt=next()<.01?12+next()*18:6+next()*4
      time+=dt
      frames.push(dt)
      clock.sample(dt)
    }
    const result=summarize(frames)
    assert.ok(result.fps>75)
    assert.deepEqual(calls,result.low1<50?[1]:[])
  }
})
