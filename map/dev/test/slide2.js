(async()=>{const d=__dbg;for(let i=0;i<300&&!d.MOBS.some(m=>m.sp==='wolf'&&m.cb);i++)await new Promise(o=>setTimeout(o,1000));d.manual(true);
d.teleport(250,385);for(let i=0;i<5;i++)d.frame(1,1/30);d.cbSpawnWolves(3);
const W=d.MOBS.filter(m=>m.sp==='wolf'&&m.cb&&m.cb.agg);const v=new THREE.Vector3();const toes=W.map(m=>{const T=[];m.g.traverse(o=>{if(/^(rear|front)Toe/.test(o.name))T.push(o)});return T});
const REC=[];const prev=W.map(()=>null),pp=W.map(m=>[m.X,m.Y]);const sl=[],bs=[];let pmove=0,last=[d.P.X,d.P.Y],hurts0=d.CB.hurtCount,cont=0;const st={};
for(let f=0;f<240;f++){const h0=d.CB.hurtCount;d.frame(1,1/30);const h1=d.CB.hurtCount;
 const mv=Math.hypot(d.P.X-last[0],d.P.Y-last[1]);if(h1===h0&&mv>.002&&!(d.CB.kx||d.CB.ky)){pmove+=mv;cont++}last=[d.P.X,d.P.Y];
 W.forEach((m,i)=>{st[m.cb.st]=(st[m.cb.st]||0)+1;const cur=toes[i].map(t=>{t.getWorldPosition(v);const X=v.x+600,Y=550-v.z;return[X,Y,v.y-d.gridH(X,Y)]});
  const bv=Math.hypot(m.X-pp[i][0],m.Y-pp[i][1])*30;pp[i]=[m.X,m.Y];if(prev[i]&&(m.cb.st==='chase')&&bv>.5){cur.forEach((c,k)=>{const p=prev[i][k];REC.push([i*10+k,c[2],p[2],Math.hypot(c[0]-p[0],c[1]-p[1])*30,bv])});bs.push(bv)}prev[i]=cur})}
const mn={};for(const r of REC){const a=mn[r[0]]||(mn[r[0]]=[]);a.push(r[1])}for(const k in mn){mn[k].sort((a,b)=>a-b);mn[k]=mn[k][Math.floor(mn[k].length*.05)]}const rat=[];for(const r of REC){const t=mn[r[0]]+.035;if(r[1]<t&&r[2]<t){sl.push(r[3]);rat.push(r[3]/Math.max(r[4],.1))}}rat.sort((a,b)=>a-b);window.__rat=rat;sl.sort((a,b)=>a-b);bs.sort((a,b)=>a-b);const q=(a,r)=>+(a[Math.floor(a.length*r)]||0).toFixed(2);
console.log('scn SLIDE '+JSON.stringify({ratMed:+(rat[rat.length>>1]||0).toFixed(2),ratP80:+(rat[Math.floor(rat.length*.8)]||0).toFixed(2),n:sl.length,slideMed:q(sl,.5),slideP80:q(sl,.8),bodyMed:q(bs,.5),bodyP80:q(bs,.8),playerPushNoHurt:+pmove.toFixed(2),frames:cont,hurts:d.CB.hurtCount-hurts0,st}))})()
