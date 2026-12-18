import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import {createDetail} from '../../render/detail.mjs'
const T=createRequire(import.meta.url)(process.env.THREE||'three')
const html=readFileSync(new URL('../../../index.html',import.meta.url),'utf8')

test('小地圖靜止 240 幀只畫 40 次，移動、轉向、任務、錢袋與大地圖立即更新',()=>{
  const snippet=html.slice(html.indexOf('const mmPaint='),html.indexOf('function drawMinimap()'))
  const state=Function(`
    let oldMap188=false,mmBig=false,MMR=64,qMX=NaN,qMY=NaN,qMk=null,bag=null
    const P={X:0,Y:0},cam={yaw:0},mmBagGet=()=>bag
    ${snippet}
    return {tick:()=>mmDue(1/60),P,cam,bag:()=>bag={},target:()=>qMX=8,open:()=>mmBig=true}
  `)()
  assert.equal(Array.from({length:240},state.tick).filter(Boolean).length,40)
  for(const change of [()=>state.P.X++,()=>state.cam.yaw+=.1,state.target,state.bag]){
    change()
    assert.ok(state.tick())
    assert.ok(!state.tick())
  }
  state.open()
  assert.ok(state.tick()&&state.tick())
})

test('極致民居兩道交疊帶、陰影、還原和切檔',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(65,1,.1,300)
  const root=new T.Group(),lod=new T.LOD(),items=[{lod}]
  const api=createDetail(T,scene,items)
  const middle=new T.BoxGeometry(),near=new T.BoxGeometry(),far=new T.BoxGeometry()
  const house=new T.Mesh(middle,new T.MeshPhongMaterial())
  api.remember(house)
  house.geometry=near
  lod.addLevel(house,0)
  lod.addLevel(new T.Mesh(far,new T.MeshPhongMaterial()),106)
  root.add(lod)
  api.addSource(root,lod)
  const view=(z,q='extreme',old=false)=>{
    root.position.z=-z
    scene.updateMatrixWorld()
    camera.updateMatrixWorld()
    api.changed(lod)
    api.update(camera,q,old)
    const active=scene.children.filter(o=>o.isInstancedMesh&&o.visible&&o.count)
    const map=new Map(active.filter(m=>!m.castShadow).map(m=>[m.geometry,m.instanceColor.getX(0)]))
    for(const m of active)if(m.castShadow)assert.equal(m.geometry,far)
    return map
  }
  assert.equal(view(26).get(near),1)
  assert.equal(view(36).get(near),-.5)
  assert.equal(view(36).get(middle),.5)
  assert.equal(view(80).get(middle),1)
  assert.equal(view(106).get(middle),-.5)
  assert.equal(view(106).get(far),.5)
  assert.equal(view(120).get(far),1)
  for(const q of ['high','ultra'])assert.equal(view(55,q).get(near),1)
  assert.equal(view(60,'extreme',true).get(near),1)
  house.geometry=middle
  assert.equal(view(36).size,1)
})

test('闊葉樹近身保留高模，遠處接回既有分級，密林與超高不變',()=>{
  const code=html.slice(html.indexOf('function putPlant('),html.indexOf('function plantUpload('))
  const run=Function('QN','d','a','oldTrees188',`
    const gates=[],Q={hq:true},detailAPI={},o3={scale:{y:6}},out={}
    const layers=[],hqBaked=['h','q','m','f'],mediumOak=['p','q','m','f']
    function writePlant(s,c,key,cut){out[key]=cut}
    ${code}
    putPlant({h:{geometry:{index:1}},p:{geometry:{index:2}},c:true,q:true},{},d,a,185,265)
    return out
  `)
  assert.deepEqual(run('extreme',15,80),{h:1})
  assert.deepEqual(run('extreme',21,80),{h:-.5,p:.5})
  assert.deepEqual(run('extreme',48,80),{p:1})
  assert.deepEqual(run('extreme',80,80),{p:-.5,q:.5})
  assert.deepEqual(run('extreme',21,26),{h:1})
  assert.deepEqual(run('ultra',40,55),{h:1})
  assert.deepEqual(run('extreme',45,80,true),{h:1})
})
