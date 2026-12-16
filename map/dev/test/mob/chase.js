// 僅注入本機測試頁，固定地面與碰撞物。沿用正式模型、植被格、移動、轉身、出招和身體修正。
window.runChase=async label=>{
 const all=MOBS.slice(),times=[],longs=[],rows=[]
 const observer=new PerformanceObserver(list=>longs.push(...list.getEntries()))
 observer.observe({entryTypes:['longtask']})
 const canvas=document.createElement('canvas')
 canvas.id='traces';canvas.width=1080;canvas.height=700
 canvas.style='position:fixed;top:0;left:0;z-index:2147483647'
 document.body.append(canvas)
 const g=canvas.getContext('2d')
 g.fillStyle='#10212c';g.fillRect(0,0,1080,700)
 g.fillStyle='white';g.font='bold 22px "Noto Sans CJK TC",sans-serif'
 g.fillText('T116   /   '+(label==='before'?'修改前':'修改後')+'      •   30 Hz      ● 起點      ◆ 玩家      — 追擊至首次出招',24,36)
 const scenes=[
  ['密集樹幹','wolf',[[0,-.65,.45],[0,.65,.45],[0,2,.52],[0,-2,.52]]],
  ['灌木叢','wolf',[],[-3,-1.5,0,1.5,3]],
  ['L 形牆角','boar',[[0,0,.3,3],[-2,3,2,.3]]],
  ['U 形牆','wolf',[[0,0,.3,3],[-3,3,3,.3],[-3,-3,3,.3]]],
  ['大片灌木','lynx',[],[-4,-2.5,-1,0,1,2.5,4]],
  ['交錯牆','boar',[[-2,-2,.25,4],[2,2,.25,4]]]
 ]
 // 舊多人測試的真實座標。主控在遠方，遠端隊友才是目標，起點已埋進植被。
 let remote
 if(label==='after'){
  const m=all.filter(o=>o.sp==='boar').at(-1),focus={X:250,Y:385,remote:true}
  MOBS.length=0;MOBS.push(m)
  P.X=470;P.Y=243
  Object.assign(m,{X:250,Y:375,y:gridH(250,375),head:0,v1:0,bfOk:false,
   net:{follow:false,focus,target:()=>focus,attack:0,solo:()=>false}})
  Object.assign(m.cb,{st:'chase',agg:true,t:0,cd:.5})
  if(!mobClipN(m.X,m.Y,m,m.head))throw Error('原野灌木座標已變更')
  let i=0
  for(;i<240&&m.cb.st==='chase';i++){
   await scheduler.yield()
   stepMobs(1/30);navTick()
  }
  if(m.cb.st!=='wind'||mobClipN(m.X,m.Y,m,m.head))throw Error('主控未脫離灌木並開始出招')
  remote=+(i/30).toFixed(3)
  m.cb.route=null
  await scheduler.yield()
 }
 const base=600
 gridH=walkTop=slopeAt=()=>0;waterAt=()=>-10
 CB.dead=false;P.X=base+6;P.Y=base
 rockGrid.clear()
 let seed=116
 Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)
 const begin=performance.now()
 for(const [name,sp,walls,brush=[]] of scenes){
  seed=116
  const m=all.find(o=>o.sp===sp),c=m.cb
  MOBS.length=0;MOBS.push(m)
  PACK=null;PACK_T=0
  Object.assign(m,{X:base-7,Y:base,y:0,head:Math.PI/2,v1:0,hide:false,bfOk:false,net:null,uT:1})
  Object.assign(c,{st:'chase',jam:0,agg:true,t:0,cd:.5,mcd:{},aimKey:null,route:null,via:0,side:0,capT:0})
  CVG.clear()
  for(const y of brush){
   const e={x:base,y:base+y,t:'sb',s:1},key=Math.floor(e.x/CVS)*1000+Math.floor(e.y/CVS)
   if(!CVG.has(key))CVG.set(key,[])
   CVG.get(key).push(e)
  }
  blocked=(x,y)=>walls.some(([a,b,r,h])=>h?
   Math.abs(x-base-a)<r+PR&&Math.abs(y-base-b)<h+PR:
   Math.hypot(x-base-a,y-base-b)<r+PR)
  const path=[],index=rows.length
  let attack=0,stall=0
  for(let i=0;i<240;i++){
   await scheduler.yield()
   const start=performance.now()
   stepMobs(1/30)
   if(typeof navTick==='function')navTick()
   times.push(performance.now()-start)
   if(c.st==='wind'){attack=(i+1)/30;break}
   path.push([m.X-base,m.Y-base])
   for(let j=i-1;j>=0&&Math.hypot(m.X-base-path[j][0],m.Y-base-path[j][1])<.2;j--)
    stall=Math.max(stall,(i-j)/30)
  }
  rows.push({name,attack:+attack.toFixed(3),stall:+stall.toFixed(3)})
  g.save();g.translate(180+360*(index%3),208+320*Math.floor(index/3))
  g.fillStyle='#1c3341';g.fillRect(-170,-148,340,304)
  g.fillStyle='white';g.font='bold 17px "Noto Sans CJK TC",sans-serif';g.fillText(name+'  /  '+m.cb.name,-152,-119)
  g.font='15px "Noto Sans CJK TC",sans-serif';g.fillText((attack?attack.toFixed(2)+' s':'8 秒逾時')+'     最長停滯 '+stall.toFixed(2)+' s',-152,136)
  g.scale(16,16)
  function disk(x,y,r){g.beginPath();g.arc(x,y,r,0,7);g.fill()}
  g.fillStyle='#a5866d'
  for(const [x,y,r,h] of walls)if(h)g.fillRect(x-r,y-h,r*2,h*2);else disk(x,y,r)
  g.fillStyle='#529569';for(const y of brush)disk(0,y,.82)
  g.strokeStyle='#63dbff';g.lineWidth=.14;g.beginPath();g.moveTo(-7,0)
  for(const [x,y] of path)g.lineTo(x,y)
  g.stroke();g.fillStyle='white';disk(-7,0,.27)
  g.fillStyle='#ffcd70';g.translate(6,0);g.rotate(Math.PI/4);g.fillRect(-.3,-.3,.6,.6);g.restore()
 }
 const end=performance.now()
 await new Promise(resolve=>setTimeout(resolve,150))
 observer.disconnect()
 times.sort((a,b)=>a-b)
 return {rows,remote,frames:times.length,p95:times[Math.floor(times.length*.95)],max:times.at(-1),
  long:longs.filter(e=>e.startTime<end&&e.startTime+e.duration>begin).length}
}
