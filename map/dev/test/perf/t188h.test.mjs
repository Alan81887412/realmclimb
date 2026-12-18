import test from 'node:test'
import assert from 'node:assert/strict'
import {run} from '../../render/trace188h.mjs'

function setup(t,fail=false){
  const oldWindow=global.window,oldDocument=global.document
  t.after(()=>{
    if(oldWindow===undefined)delete global.window
    else global.window=oldWindow
    if(oldDocument===undefined)delete global.document
    else global.document=oldDocument
  })
  global.document={hidden:true}
  const bank={},u={uWc:{},tW:{},mirrorTier:{value:0}}
  const water={material:{uniforms:u},onBeforeRender(){u.mirrorTier.value=2}}
  const scene={children:[water],getObjectByName:()=>null}
  let read=bank,reads=0,manual=false
  const gl={
    READ_FRAMEBUFFER:1,READ_FRAMEBUFFER_BINDING:2,
    getParameter(key){assert.equal(key,2);return read},
    bindFramebuffer(k,target){assert.equal(k,1);read=target},
    readPixels(){assert.equal(read,null);reads++},
    finish(){},isContextLost:()=>false,getError:()=>0,
  }
  const r={
    getContext:()=>gl,
    shadowMap:{render(){}},
    renderBufferDirect(){assert.equal(read,bank)},
    render(s){
      this.shadowMap.render(s===scene?[{}]:[],s)
      if(s!==scene)return
      water.onBeforeRender()
      if(fail)throw Error('測試中斷')
      this.renderBufferDirect({},s,{},{},water)
      this.renderBufferDirect({},s,{},{},{})
    }
  }
  const d={P:{},cam:{},scene,renderer:r,manual(v){manual=v},frame(n){
    assert.ok(manual)
    while(n--){
      this.stage188h?.('cloud')
      r.render({})
      this.stage188h?.('update')
      this.stage188h?.('ui')
      this.stage188h?.('post')
      r.render(scene)
      r.render({})
    }
  }}
  global.window={__dbg:d}
  const {render,renderBufferDirect}=r,shadow=r.shadowMap.render,resolve=water.onBeforeRender
  return function check(){
    assert.equal(read,bank)
    assert.equal(r.render,render)
    assert.equal(r.renderBufferDirect,renderBufferDirect)
    assert.equal(r.shadowMap.render,shadow)
    assert.equal(water.onBeforeRender,resolve)
    assert.equal(d.stage188h,undefined)
    assert.ok(manual)
    return reads
  }
}

test('隱藏分頁逐幀分段，陰影與倒影不重計，按耗時排序並保留原始順序',t=>{
  const check=setup(t)
  const {average,slowest}=run(13,{warm:2})
  assert.equal(check(),1+average.reads*13)
  assert.equal(slowest.length,10)
  assert.equal(window.__t188h.status,'done')
  assert.equal(average.mainPasses,1)
  assert.equal(average.shadowPasses,1)
  assert.equal(average.waterDraws,1)
  assert.ok(average.reads>=8)
  for(let i=1;i<10;i++)assert.ok(slowest[i-1].ms>=slowest[i].ms)
  for(const [i,row] of window.__t188h.rows.entries()){
    assert.equal(i,row.frame)
    assert.ok(row.ssr)
    assert.ok(Math.abs(row.ms-row.update-row.ui-row.scene-row.shadow-row.cloud-row.reflection-row.post)<1e-5)
  }
})
test('整幀模式每幀只讀回一次，短樣本不補幀',t=>{
  const check=setup(t)
  const {average,slowest}=run(3,{warm:0,split:false})
  assert.equal(average.reads,1)
  assert.equal(check(),4)
  assert.equal(slowest.length,3)
})
test('繪製中斷時恢復方法並記錄錯誤',t=>{
  const check=setup(t,true)
  assert.throws(()=>run(1,{warm:0}),/測試中斷/)
  check()
  assert.equal(window.__t188h.status,'error')
})
