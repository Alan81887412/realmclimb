// 僅插入走測 HTTP 回應。時間區間採同步呼叫，網路、Promise 與 Worker 在途時間不列入主線程。
window.spans=[]
window.timed=function(name,fn){
 return function(...args){
  const start=performance.now()
  try{return fn.apply(this,args)}
  finally{const end=performance.now();if(end-start>=.005)spans.push([name,start,end])}
 }
}
window.sampleGL=function(renderer,interval){
 const gl=renderer.getContext(),render=renderer.render,pixel=new Uint8Array(4)
 for(const [key,list] of Object.entries({
  texture:['texImage2D','texSubImage2D','compressedTexImage2D','compressedTexSubImage2D','generateMipmap'],
  buffer:['bufferData','bufferSubData'],
  program:['compileShader','linkProgram','getProgramParameter','getShaderParameter','getProgramInfoLog','getShaderInfoLog','getActiveUniform','getActiveAttrib']
 }))for(const method of list)gl[method]=timed(key,gl[method])
 renderer.initTexture=interval?timed("warm",renderer.initTexture):()=>{}
 let step=0
 const draw=timed('draw',render)
 const fence=timed('fence',()=>gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel))
 renderer.render=function(scene,camera){
  if(!interval||!ts.walk||step++%interval)return
  draw.call(renderer,scene,camera)
  fence()
 }
}
// Meshopt 與 Basis 均以 onmessage 接收結果。此處只量回呼本身，不把非同步等待算進來。
if (window.Worker) {
 const desc=Object.getOwnPropertyDescriptor(Worker.prototype,'onmessage')
 if(desc?.configurable && desc.set){
  Object.defineProperty(Worker.prototype,'onmessage',{
   ...desc,
   set(fn){desc.set.call(this,typeof fn==='function'?timed('worker',fn):fn)}
  })
 }
}
