// T143。只在本機測試頁注入，取真實出生表、地形、植被與模型。每區分層抽樣。
window.survey=async (seed,wolfCase,fixed=[])=>{
 const all=MOBS.slice(),rows=[],dt=1/30
 const random=s=>()=>((s=Math.imul(s,1664525)+1013904223>>>0)/4294967296)
 setTide('mid',true)
 const rand=random(seed),original=Math.random,brush=WOLFMOD.R.brushBlocked
 const zones=SPAWN.map(z=>z.slice(0,5)).filter(([sp,x,y],i)=>MOBCB[sp]&&SPAWN.findIndex(z=>z[0]===sp&&z[1]===x&&z[2]===y)===i)
 zones.push(['lynx',592,343,1,24])
 const ends=bridgePlans.flatMap(([a,b,c,d])=>[[a,b],[c,d]])
 const stand=(x,y)=>!blocked(x,y,gridH(x,y),true)&&slopeAt(x,y)<.65&&waterAt(x,y)<=gridH(x,y)
 function sample(m,hx,hy,rad,extra){
  const pool=[],trees=TREES.filter(t=>Math.hypot(t.x-hx,t.y-hy)<rad+30)
  const attempts=m.sp==='deer'&&extra==='bank'?12000:1800
  for(let i=0;i<attempts;i++){
   const a=rand()*Math.PI*2,d=5+rand()*(m.cb.aggro-5.1),u=Math.sin(a),v=Math.cos(a)
   const x=hx+(rand()-.5)*rad-(extra?u*d:0),y=hy+(rand()-.5)*rad-(extra?v*d:0)
   const tx=x+u*d,ty=y+v*d,h=rand()*6.28
   if(!stand(x,y)||!stand(tx,ty)||!mobFree(x,y,m,h,gridH(x,y)+.4))continue
   const tags=[]
   if(extra==='bridge')tags.push('橋頭')
   if(brush(CVG,CVS,tx,ty,0,0,0,0))tags.push('灌木內')
   else if(brush(CVG,CVS,tx,ty,0,0,0,.8))tags.push('灌木邊')
   if(brush(rockGrid,CVS,x+u*d/2,y+v*d/2,u,v,d/2,.35))tags.push('石後')
   if(trees.some(t=>Math.hypot(t.x-tx,t.y-ty)<3))tags.push('樹旁')
   if(slopeAt(tx,ty)>.22)tags.push('坡')
   if(ends.some(([a,b])=>Math.hypot(a-tx,b-ty)<4))tags.push('橋口')
   for(let j=0;j<8;j++){
    const X=tx+3*Math.cos(j*Math.PI/4),Y=ty+3*Math.sin(j*Math.PI/4)
    if(waterAt(X,Y)>gridH(X,Y)){tags.push('水邊');break}
   }
   if(!chaseClear(m,x,y,tx,ty))tags.push('有阻擋')
   if(extra==='bank'&&!tags.includes('水邊'))continue
   if(extra==='bridge'&&!tags.includes('橋口'))continue
   pool.push({sp:m.sp,hx,hy,rad,x,y,h,tx,ty,tags,extra})
  }
  const picks=[]
  if(extra){
   for(const tag of ['石後','水邊','坡']){
    const j=pool.findIndex(p=>p.tags.includes(tag))
    if(j>=0)picks.push(...pool.splice(j,1))
   }
  }
  for(let i=0;i<4&&!extra;i++)for(const tag of ['石後','水邊','橋口','灌木內','灌木邊','樹旁','坡','有阻擋']){
   const j=pool.findIndex(p=>p.tags.includes(tag))
   if(j>=0&&picks.length<30)picks.push(...pool.splice(j,1))
  }
  return picks.concat(pool.slice(0,(extra?3:30)-picks.length))
 }
 function tick(){
  PACK_T-=dt;stepMobs(dt);navTick()
 }
 function trial(m,base,p,id,roll=0){
  const {x,y,h,tx,ty,hx,hy,rad}=p
  function reset(){
   Math.random=random(seed+id+roll*104729)
   hideTel(m);navQueue.length=0;PACK=null;PACK_T=0
   window.RC_SAFE=window.RC_MODAL=false
   Object.assign(CB,{dead:false,mode:false,hp:D.maxHp,hurt:null})
   Object.assign(P,{X:tx,Y:ty,y:gridH(tx,ty)})
   Object.assign(m,{X:x,Y:y,y:gridH(x,y),hx,hy,rad,head:h,hide:false,net:null,uT:1,bfOk:false,v1:0,va:0,px:x,py:y,st:'idle',t:2})
   m.g.position.copy(E(x,y,m.y));m.g.rotation.y=Math.PI-h
   m.cb={...base,st:'roam',agg:false,cd:.5,mcd:{},route:null,t:0,capT:0,aimKey:null}
   if(m.sp==='boar'){
    tick()
    if(m.cb.agg)throw Error('中立野豬主動索敵')
    CB.mode=true
   }
   tick()
   if(!m.cb.agg)throw Error('未感知 '+id)
  }
  // 野鹿只反擊。原有 348 個樣本先跑，維持各自亂數與編號。
  if(m.sp==='deer'){
   reset()
   // 額外樣本把玩家放在橋口或岸邊，鹿可能在對岸。回到鹿自身的起點附近。
   const homeX=p.extra?x:hx,homeY=p.extra?y:hy
   m.hx=homeX;m.hy=homeY
   const c=m.cb,trace=[]
   let clip=0,overlap=0,stall=0,still=0,sx=x,sy=y,guard=0,furthest=Math.hypot(tx-x,ty-y)
   for(let i=0;i<300&&c.agg;i++){
    tick()
    if(i%3===0)trace.push([m.X,m.Y,m.head])
    if(mobClipN(m.X,m.Y,m,m.head))clip++
    if(heroGapAt(m,P.X,P.Y)<-.05)overlap++
    if(c.st==='wind')throw Error('健康野鹿主動攻擊 '+id)
    if(c.guard)guard++
    furthest=Math.max(furthest,Math.hypot(m.X-tx,m.Y-ty))
    if(Math.hypot(m.X-sx,m.Y-sy)>.2){sx=m.X;sy=m.Y;still=0}
    else stall=Math.max(stall,++still)
   }
   const resetOK=!c.agg&&c.st==='roam'
   P.X=hx+100;P.Y=hy+100
   let home=0
   while(Math.hypot(m.X-homeX,m.Y-homeY)>.8*(5+rad)&&home<900){tick();home++}
   return {...p,id,trace,clip,overlap,stall,guard,resetOK,home,furthest}
  }
  // 靜止 12 秒，從感知進入 chase 算到首次實際命中，另記起手。
  reset()
  const path=[],trace=[],c=m.cb
  let guard=0,wait=0,activeStall=0
  let stall=0,pinned=false,wind=0,hit=0,clip=0,jitter=false,circle=false
  for(let i=1;i<=360;i++){
   tick()
   if(i%3===1)trace.push([m.X,m.Y,m.head])
   if(mobClipN(m.X,m.Y,m,m.head))clip++
   if(c.st==='wind'&&c.t===0){
    if(!wind)wind=i
    const M=c.moves[c.mv]
    if((M.shape==='line'||M.shape==='leap')&&!chaseClear(m,m.X,m.Y,tx,ty))
     throw Error('突進起手通道被擋 '+id)
   }
   if(c.hitDone&&!c.miss){hit=i;break}
   if(c.st!=='chase'){path.length=0;continue}
   if(c.guard){
    if(!guard)guard=i
    wait++
   }else wait=0
   path.push([m.X,m.Y,m.head])
   let turn=0,flips=0,last=0,still=true
   for(let j=path.length-2;j>=0;j--){
    const [a,b,h]=path[j],n=path.length-1-j,d=Math.hypot(a-m.X,b-m.Y)
    if(d>=.2)still=false
    if(still){
     stall=Math.max(stall,n)
     if(!wait)activeStall=Math.max(activeStall,n)
    }
    if(still&&n===46){
     const a=Math.atan2(tx-m.X,ty-m.Y)
     if(!mobFree(m.X,m.Y,m,a)||!mobFree(m.X+.25*Math.sin(a),m.Y+.25*Math.cos(a),m,m.head))pinned=true
    }
    if(n>90&&!still)break
    const dh=ang(path[j+1][2]-h)
    turn+=dh
    if(n<=30&&Math.abs(dh)>.05){if(dh*last<0)flips++;last=dh}
    if(n===30&&flips>=5&&d<.5)jitter=true
    if(Math.abs(turn)>5.24&&d<1)circle=true
   }
  }
  if(wolfCase)return {id,roll,wind,hit,stall}
  const guardY=c.guard?m.Y:null
  // 獨立的終點檢查。無命中時另列短招範圍內可通過接觸面檢查的角度數。
  let openings=null,resume=null
  if(!hit){
   openings=0
   const reach=(c.moves.wolf_snap||c.moves.boar_spin||c.moves.tiger_swipe).max
   for(let i=0;i<72;i++){
    const b=i*Math.PI/36
    for(let d=reach;d>1;d-=.2){
     const u=tx-d*Math.sin(b),v=ty-d*Math.cos(b)
     if(contactClear(m,u,v,tx,ty,d)&&mobFree(u,v,m,b,gridH(u,v)+.4)){openings++;break}
    }
   }
   // #319 往最近的空地仍在城內。另將玩家放到牆外同側，保留野獸狀態驗能否立即重追。
   const wall=seed===143&&id===319
   if(wall){
    if(!stand(tx,326)||wildCover(tx,326,0,0,0,PR)||mobBlockHero(tx,326,gridH(tx,326)))throw Error('牆外複驗位置不可站')
    Object.assign(P,{X:tx,Y:326,y:gridH(tx,326)})
    resume=0
    for(let j=1;j<=240;j++){
     tick()
     if(c.hitDone&&!c.miss){resume=j;break}
    }
   }
   // 玩家從原站位往最近的空地步行，不重設野獸。沒有可走直線就另記。
   if(!wall)resume=-1
   exit:for(let n=10;!wall&&n<=40;n+=5)for(let k=0;k<24;k++){
    const u=.15*Math.sin(k*Math.PI/12),v=.15*Math.cos(k*Math.PI/12)
    if(wildCover(tx+n*u,ty+n*v,0,0,0,.8))continue
    let ok=true
    for(let j=1;j<=n;j++){
     const a=tx+j*u,b=ty+j*v
     if(!stand(a,b)||mobBlockHero(a,b,gridH(a,b))){ok=false;break}
    }
    if(!ok)continue
    resume=0
    let stopped=false
    for(let j=1;j<=240;j++){
     const a=tx+j*u,b=ty+j*v
     if(j<=n&&mobBlockHero(a,b,gridH(a,b)))stopped=true
     if(j<=n&&!stopped){P.X=a;P.Y=b;P.y=gridH(a,b)}
     tick()
     if(c.hitDone&&!c.miss){resume=j;break}
    }
    break exit
   }
   console.log('T143 miss',id,openings,'resume',resume)
  }
  // 同站位重新感知，玩家以 6 m/s 風箏四秒，再移出 45 m 脫戰線。
  reset()
  let kiteClip=0,overlap=0,kite=0,a=Math.atan2(tx-x,ty-y)
  for(let i=0;i<120;i++){
   for(const offset of [0,.55,-.55,1.15,-1.15,1.65,-1.65,Math.PI]){
    const X=P.X+.2*Math.sin(a+offset),Y=P.Y+.2*Math.cos(a+offset)
    if(!stand(X,Y)||mobBlockHero(X,Y,gridH(X,Y)))continue
    P.X=X;P.Y=Y;P.y=gridH(X,Y);a+=offset;kite++;break
   }
   CB.hp=D.maxHp;tick()
   if(mobClipN(m.X,m.Y,m,m.head))kiteClip++
   if(!(m.cb.lift>.3)&&heroGapAt(m,P.X,P.Y)<-.05)overlap++
  }
  const out=Math.hypot(m.X-hx,m.Y-hy)
  const away=Math.atan2(m.X-hx,m.Y-hy)
  P.X=m.X+55*Math.sin(away);P.Y=m.Y+55*Math.cos(away);tick()
  const resetOK=!m.cb.agg&&m.cb.st==='roam'
  let home=0
  while(Math.hypot(m.X-hx,m.Y-hy)>.8*(5+rad)&&home<900){tick();home++}
  return {...p,trace,guard,guardY,wait,activeStall,openings,resume,out,id,wind,hit,stall,pinned,clip,jitter,circle,kite,overlap,kiteClip,resetOK,home}
 }
 // 固定 #69 地形與朝向，改變出招亂數和同種野獸先前量得的膠囊，仍讓骨架逐幀更新最大值。
 if(wolfCase){
  const m=all.find(o=>o.sp==='wolf'),base={...m.cb},cap=CAPS.wolf
  MOBS.length=0;MOBS.push(m)
  try{
   for(let i=0;i<128;i++){
    CAPS.wolf={W:.6,F:2.15+(i%8)*.035,B:.85+(i%7)*.07}
    rows.push(trial(m,base,wolfCase,69,i))
    Math.random=original
    await scheduler.yield()
   }
  }finally{CAPS.wolf=cap;Math.random=original}
  return rows
 }
 for(const sp of Object.keys(MOBCB)){
  const m=all.find(o=>o.sp===sp),base={...m.cb}
  MOBS.length=0;MOBS.push(m)
  const native=zones.filter(z=>z[0]===sp)
  const dist=([a,b])=>Math.min(...native.map(([,x,y])=>Math.hypot(a-x,b-y)))
  const [bx,by]=ends.sort((a,b)=>dist(a)-dist(b))[0]
  // 最近的河岸，避免在沒有水的原生區硬塞水邊樣本。
  const [wx,wy]=ends.find(([a,b])=>Array.from({length:16},(_,i)=>[a+5*Math.sin(i*.4),b+5*Math.cos(i*.4)]).some(([x,y])=>waterAt(x,y)>gridH(x,y)))
  for(const [,hx,hy,,rad,extra=false] of [...native,[sp,bx,by,1,6,'bridge'],[sp,wx,wy,1,24,'bank']]){
   // 仍消耗相同亂數，讓後面的鹿群保持原本種子序列。
   let picks=sample(m,hx,hy,rad,extra)
   if(rows.length<fixed.length){
    picks=fixed.slice(rows.length,rows.length+(extra?3:30))
    if(picks.some(p=>p.sp!==sp||p.hx!==hx||p.hy!==hy||p.extra!==extra))throw Error('T143 出生區不符 '+rows.length)
   }
   console.log('T143',sp,hx,hy,picks.length)
   if(picks.length!==(extra?3:30))throw Error('樣本不足')
   for(const p of picks){
    if(fixed.length&&p.tags.includes('灌木內')&&!brush(CVG,CVS,p.tx,p.ty,0,0,0,0))throw Error('灌木座標已變更 '+rows.length)
    const r=trial(m,base,p,rows.length)
    rows.push(r)
    if(sp==='deer'){if(r.stall>45||r.home===900||r.clip||r.overlap)console.log('T143 deer',r.id,r.stall,r.guard,r.home)}
    else if(!r.hit||r.stall>45||r.home===900||r.kiteClip||r.clip)console.log('T143',r.id,r.tags.join(','),r.wind,r.hit,r.stall,r.clip,r.kiteClip,r.home)
    Math.random=original
    await scheduler.yield()
   }
  }
 }
 // 用最差樣本的實際軌跡重建現場。只移動檢視鏡頭，保留原地圖模型。
 window.surveyShot=id=>{
  const row=rows[id],{sp,x,y,tx,ty,trace}=row,m=all.find(o=>o.sp===sp)
  for(const o of all)o.g.visible=false
  MOBS.length=0;MOBS.push(m)
  const [X,Y,h]=trace.at(-1)
  Object.assign(m,{X,Y,head:h,y:gridH(X,Y),hide:false})
  m.g.visible=true;m.g.position.copy(E(X,Y,m.y));m.g.rotation.y=Math.PI-h
  hideTel(m)
  Object.assign(P,{X:tx,Y:ty,y:gridH(tx,ty)})
  hero.visible=true;hero.position.copy(E(tx,ty,P.y));hero.rotation.y=Math.PI-Math.atan2(X-tx,Y-ty)
  const a=Math.atan2(tx-x,ty-y),u=Math.sin(a),v=Math.cos(a)
  const along=[],across=[]
  for(const [i,j] of [[x,y],...trace,[tx,ty]]){
   along.push((i-x)*u+(j-y)*v);across.push((i-x)*v-(j-y)*u)
  }
  const mid=q=>(Math.max(...q)+Math.min(...q))/2,span=q=>Math.max(...q)-Math.min(...q)
  const cx=x+mid(along)*u+mid(across)*v,cy=y+mid(along)*v-mid(across)*u
  const d=6+Math.max(span(along)*.8,span(across)*1.25)
  camera.near=Math.max(.1,d-4);camera.updateProjectionMatrix()
  camera.position.copy(E(cx-v*d*.2,cy+u*d*.2,gridH(cx,cy)+d))
  camera.lookAt(E(cx,cy,gridH(cx,cy)))
  camera.updateMatrixWorld();camera.getWorldDirection(camDir)
  plantFrustum.setFromProjectionMatrix(plantVP.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
  updTrees();updCover();updGrass();updPlants()
  updateGround();updateScenery();fogCull(15)
  renderer.render(scene,camera)
  const canvas=document.createElement('canvas')
  canvas.width=1080;canvas.height=700
  const g=canvas.getContext('2d')
  g.drawImage(renderer.domElement,0,0,1080,700)
  function point(x,y){
   const v=E(x,y,gridH(x,y)+.25).project(camera)
   return [(1+v.x)*540,(1-v.y)*350]
  }
  // 俯視圖也標出實際圓形植被碰撞範圍，包含角色周圍被淡化的灌木。
  g.lineWidth=1.5;g.strokeStyle='rgba(251,254,210,.84)'
  for(const e of COVER){
   if(Math.hypot(e.x-cx,e.y-cy)>d*1.6)continue
   const r=e.s*(e.t==='sb'?.82:1.02)
   g.beginPath()
   for(let i=0;i<=32;i++)g.lineTo(...point(e.x+r*Math.cos(i*Math.PI/16),e.y+r*Math.sin(i*Math.PI/16)))
   g.stroke()
  }
  g.beginPath();g.moveTo(...point(x,y))
  for(const [a,b] of trace)g.lineTo(...point(a,b))
  g.lineJoin='round';g.lineWidth=6;g.strokeStyle='#182832';g.stroke()
  g.lineWidth=3;g.strokeStyle='#ffbf51';g.stroke()
  for(const [a,b,color] of [[x,y,'#ffbf51'],[tx,ty,'#72e7ff']]){
   g.beginPath();g.arc(...point(a,b),7,0,2*Math.PI);g.fillStyle=color;g.fill()
   g.strokeStyle='#182832';g.stroke()
  }
  const [mx,my]=point(X,Y)
  g.strokeStyle='#ffbf51';g.beginPath();g.arc(mx,my,14,0,Math.PI*2);g.stroke()
  g.fillStyle='rgba(8,22,34,.9)';g.fillRect(0,0,1080,54)
  g.font='bold 21px sans-serif';g.fillStyle='white'
  g.fillText('T143   /   '+QN+'   /   '+sp+'   #'+id+'      stall '+(row.stall/30).toFixed(2)+' s     hit '+(row.hit?(row.hit/30).toFixed(2)+' s':'>12 s')+'     target ('+tx.toFixed(2)+', '+ty.toFixed(2)+')',24,34)
  return canvas.toDataURL('image/jpeg',.89).split(',')[1]
 }
 return rows
}
