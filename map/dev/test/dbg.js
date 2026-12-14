(async()=>{const d=__dbg;for(let i=0;i<300&&!d.MOBS.some(m=>m.sp==='wolf'&&m.cb);i++)await new Promise(o=>setTimeout(o,1000));d.manual(true);
d.teleport(250,385);for(let i=0;i<5;i++)d.frame(1,1/30);d.cbSpawnWolves(3);
const W=d.MOBS.filter(m=>m.sp==='wolf'&&m.cb&&m.cb.agg);const m=W[0];const T=[];m.g.traverse(o=>{if(/^(rear|front)Toe/.test(o.name))T.push(o)});const toe=T[0];const v=new THREE.Vector3();const L=[];
for(let f=0;f<60;f++){const x0=m.X,y0=m.Y;d.frame(1,1/30);const a=m.acts[m.cb.anim];toe.getWorldPosition(v);const X=v.x+600,Y=550-v.z;
 // toe in body frame: forward component relative to wolf position
 const fx=Math.sin(m.head),fy=Math.cos(m.head);const fwd=(X-m.X)*fx+(Y-m.Y)*fy;
 L.push([m.cb.st,m.cb.anim,a?+a.time.toFixed(3):-1,a?+a.timeScale.toFixed(2):-1,a?+a.getEffectiveWeight().toFixed(2):-1,+(Math.hypot(m.X-x0,m.Y-y0)*30).toFixed(2),+fwd.toFixed(3),+(v.y-d.gridH(X,Y)).toFixed(3),+Math.min(...T.map(t=>{t.getWorldPosition(v);return v.y-d.gridH(v.x+600,550-v.z)})).toFixed(3),+(m.snap||0).toFixed(3)].join(','))}
L.forEach((l,i)=>console.log('scn '+i+' '+l))})()
