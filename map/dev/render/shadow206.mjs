// r128 的 PCFSoft 使用 RGBA8 打包深度及 DEPTH_COMPONENT16。
// 只重用靜態灌木這一筆。先清圖，還原兩個附件，再讓本幀的其餘物件正常深度測試。
// 陰影用原生 MeshDepthMaterial，沒有主畫面的風擺或距離溶解。
export function staticShrubs(T,r,scene,sun,world){
  const gl=r.getContext()
  const clip=new T.Matrix4(), last=new T.Matrix4(), model=new T.Matrix4()
  const box=new T.Box3(), union=new T.Box3()
  let source,version,count,side,target,cache,x,y,w,h,first,original
  function release(){
    cache?.dispose()
    cache=source=target=first=null
  }
  function crop(o,g,map){
    if(!g.boundingBox)g.computeBoundingBox()
    union.makeEmpty()
    for(let i=0;i<o.count;i++){
      o.getMatrixAt(i,model)
      union.union(box.copy(g.boundingBox).applyMatrix4(model.premultiply(clip)))
    }
    x=Math.max(0,Math.floor((union.min.x+1)*map.width/2)-3)
    y=Math.max(0,Math.floor((union.min.y+1)*map.height/2)-3)
    w=Math.min(map.width,Math.ceil((union.max.x+1)*map.width/2)+3)-x
    h=Math.min(map.height,Math.ceil((union.max.y+1)*map.height/2)+3)-y
    return w>0&&h>0&&w*h<=4194304
  }
  function copy(map,save){
    const a=r.properties.get(map).__webglFramebuffer
    if(!cache){
      cache=new T.WebGLRenderTarget(w,h,{minFilter:T.NearestFilter,magFilter:T.NearestFilter,stencilBuffer:false})
      r.setRenderTarget(cache)
      r.setRenderTarget(map)
    }
    const b=r.properties.get(cache).__webglFramebuffer
    const flags=gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT
    // 只改一側綁定，離開前還原，與 three 的狀態快取一致。
    const bind=save?gl.DRAW_FRAMEBUFFER:gl.READ_FRAMEBUFFER
    gl.bindFramebuffer(bind,b)
    try{
      if(save)gl.blitFramebuffer(x,y,x+w,y+h,0,0,w,h,flags,gl.NEAREST)
      else gl.blitFramebuffer(0,0,w,h,x,y,x+w,y+h,flags,gl.NEAREST)
    }finally{gl.bindFramebuffer(bind,a)}
  }
  function handle(c,g,m,o,draw){
    const expected=first
    first=null
    if(expected!==o||c!==sun.shadow.camera||!m.isMeshDepthMaterial||o.customDepthMaterial||
       m.displacementMap||m.alphaTest||g.attributes.position.normalized)return false
    const map=sun.shadow.map
    if(!map||map!==r.getRenderTarget()||map.stencilBuffer||map.depthTexture||
       !map.depthBuffer||map.isWebGLMultisampleRenderTarget||map.scissorTest)return false
    clip.multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse).multiply(o.matrixWorld)
    if(source!==o||version!==o.instanceMatrix.version||count!==o.count||
       side!==m.side||target!==map||!last.equals(clip)){
      release()
      source=o;version=o.instanceMatrix.version;count=o.count;target=map;side=m.side
      last.copy(clip)
      return false
    }
    // 首幀與移動中直接走原路徑，連續穩定才建立快取。
    if(cache&&!r.properties.get(cache).__webglFramebuffer){
      release()
      return false
    }
    if(cache)copy(map,false)
    else{
      if(!crop(o,g,map))return false
      draw.call(r,c,null,g,m,o,null)
      copy(map,true)
    }
    return true
  }
  function shadows(lights,s,camera){
    const o=world?.cvM?.sb?.h, list=s.children
    if(s!==scene||lights.length!==1||lights[0]!==sun)return original.call(this,lights,s,camera)
    if(!o?.visible||!o.castShadow||!o.geometry.index||o.count*o.geometry.index.count<9000000||
       o.parent!==s||r.shadowMap.type!==T.PCFSoftShadowMap||s.userData.before206||s.userData.noShadow206){
      if(source)release()
      return original.call(this,lights,s,camera)
    }
    const i=list.indexOf(o)
    if(i<0)return original.call(this,lights,s,camera)
    first=o
    list[i]=list[0];list[0]=o
    try{return original.call(this,lights,s,camera)}
    finally{list[0]=list[i];list[i]=o;first=null}
  }
  return {
    handle,
    enable(){
      if(!r.capabilities.isWebGL2||original)return
      original=r.shadowMap.render
      r.shadowMap.render=shadows
    },
    disable(){
      if(r.shadowMap.render===shadows)r.shadowMap.render=original
      original=null
      release()
    },
  }
}
