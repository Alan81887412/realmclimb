// 手動診斷用。保留 manual(true)，不依賴 RAF、計時器或下載。
const stages=['update','cloud','ui','shadow','scene','reflection','post']
const round=n=>Math.round(n*1000)/1000

export function run(n=240,{warm=10,split=true,dt=1/60}={}){
  const d=window.__dbg
  if(!d?.frame||!d.manual)throw Error('請先進入遊戲')
  if(!Number.isSafeInteger(n)||n<1||!Number.isSafeInteger(warm)||warm<0||!(dt>0&&Number.isFinite(dt)))throw RangeError('請檢查幀數與步長')
  if(d.stage188h)throw Error('分段量測中')
  const r=d.renderer,gl=r.getContext(),pixel=new Uint8Array(4)
  const webgl2=!!gl.READ_FRAMEBUFFER
  const target=webgl2?gl.READ_FRAMEBUFFER:gl.FRAMEBUFFER
  const binding=webgl2?gl.READ_FRAMEBUFFER_BINDING:gl.FRAMEBUFFER_BINDING
  // 陰影、MSAA 與浮點 FBO 不能一律直接讀 RGBA8。只暫借預設讀取端並原樣還回，
  // 不改寫 DRAW_FRAMEBUFFER。讀回同一個 WebGL context 排在前面的命令。
  function sync(){
    // 不同 FBO 的工作可能仍在排隊。先排空所有目標，避免把雲等離屏成本算到下一段。
    if(split)gl.finish()
    const old=gl.getParameter(binding)
    if(old)gl.bindFramebuffer(target,null)
    try{gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)}
    finally{if(old)gl.bindFramebuffer(target,old)}
  }
  function check(){
    const code=gl.getError()
    if(code||gl.isContextLost())throw Error('WebGL 讀回或繪製失敗 '+code)
  }
  const result=window.__t188h={status:'running',split,n,warm,dt,rows:[]}
  const render=r.render,shadow=r.shadowMap.render,direct=r.renderBufferDirect
  const now=()=>performance.now()
  let row,stage,last,wait,waters,uiSeen=false
  function change(next){
    if(next==='ui')uiSeen=true
    if(next===stage)return
    if(split||!next){
      const t=now()
      sync()
      wait+=now()-t
      row.reads++
    }
    const end=now()
    row[stage]+=end-last
    last=end
    stage=next
  }
  // 只包主場景。雲與多次後製也會經過 r.render 和 shadowMap.render。
  function main(scene,...args){
    if(scene!==d.scene)return render.call(this,scene,...args)
    change('scene')
    row.mainPasses++
    // mirror.begin 已安裝 onBeforeRender。第一片水面先解析岸景，再由水面 shader 做 SSR。
    for(const [mesh,entry] of waters){
      entry.original=mesh.onBeforeRender
      mesh.onBeforeRender=entry.before
    }
    try{return render.call(this,scene,...args)}
    finally{
      for(const [mesh,entry] of waters)mesh.onBeforeRender=entry.original
      change('post')
    }
  }
  function shadows(lights,scene,...args){
    if(scene!==d.scene||!lights.length)return shadow.call(this,lights,scene,...args)
    change('shadow')
    row.shadowPasses++
    try{return shadow.call(this,lights,scene,...args)}
    finally{change('scene')}
  }
  function draw(camera,scene,geometry,material,object,...args){
    if(stage==='reflection'&&!waters.has(object))change('scene')
    return direct.call(this,camera,scene,geometry,material,object,...args)
  }
  try{
    d.manual(true)
    if(warm)d.frame(warm,dt)
    const {X:x,Y:y}=d.P
    result.view={x,y,yaw:d.cam.yaw,pitch:d.cam.pitch,dist:d.cam.dist,quality:d.quality,
      width:gl.drawingBufferWidth,height:gl.drawingBufferHeight,weather:window.RC_WEATHER?.kind,
      steps:d.scene.getObjectByName('雲帶')?.userData.steps,hidden:document.hidden}
    sync()
    check()
    waters=new Map()
    for(const mesh of d.scene.children){
      const u=mesh.material?.uniforms
      if(!u?.uWc||!u?.tW)continue
      const entry={before(...args){
        change('reflection')
        row.waterDraws++
        const v=entry.original.apply(this,args)
        if(u.mirrorTier?.value>0)row.ssr=true
        return v
      }}
      waters.set(mesh,entry)
    }
    r.render=main
    r.renderBufferDirect=draw
    r.shadowMap.render=shadows
    d.stage188h=change
    for(let frame=0;frame<n;frame++){
      row={frame,ms:0,update:0,cloud:0,ui:0,shadow:0,scene:0,reflection:0,post:0,
        syncMs:0,reads:0,waterDraws:0,ssr:false,mainPasses:0,shadowPasses:0,heap:performance.memory?.usedJSHeapSize??null}
      stage='update'
      wait=0
      const start=last=now()
      d.frame(1,dt)
      change(null)
      row.ms=last-start
      row.syncMs=wait
      check()
      if(!row.mainPasses||!row.reads||!uiSeen)throw Error('未取得完整分段，請確認使用 T188h 版本且已進入遊戲')
      uiSeen=false
      result.rows.push(row)
    }
    const {rows}=result
    const sorted=rows.slice().sort((a,b)=>b.ms-a.ms)
    const average={}
    for(const k of ['ms',...stages,'syncMs','reads','waterDraws','mainPasses','shadowPasses'])
      average[k]=round(rows.reduce((sum,r)=>sum+r[k],0)/n)
    const slowest=sorted.slice(0,10).map(r=>Object.fromEntries(Object.entries(r).map(([k,v])=>[k,typeof v==='number'?round(v):v])))
    const stats={average,slowest,p99:round(sorted[Math.floor(n/100)].ms),max:round(sorted[0].ms)}
    Object.assign(result,stats,{status:'done'})
    return stats
  }catch(e){
    result.status='error'
    result.error=String(e)
    throw e
  }finally{
    delete d.stage188h
    r.shadowMap.render=shadow
    r.render=render
    r.renderBufferDirect=direct
  }
}
