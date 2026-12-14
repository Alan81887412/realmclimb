(async()=>{const d=__dbg;for(let i=0;i<300&&!d.MOBS.some(m=>m.sp==='wolf');i++)await new Promise(o=>setTimeout(o,1000));d.manual(true);
const out={};for(const sp of['wolf','boar']){const m=d.MOBS.find(m=>m.sp===sp);if(!m)continue;const c=m.cb;m.g.updateMatrixWorld(true);
 const bones=[];m.g.traverse(o=>{if(o.isBone&&!o.children.some(k=>k.isBone))bones.push(o)});
 const v=new THREE.Vector3();
 for(const cn of[c.run,c.trot,m.spec.clips[1]]){const a=m.acts[cn];if(!a)continue;for(const k in m.acts)m.acts[k].stop();a.reset();a.setLoop(THREE.LoopRepeat);a.timeScale=1;a.weight=1;a.play();
  const D=a.getClip().duration,N=90,dt=D/N;const P=bones.map(()=>[]);m.mix.update(0);
  for(let f=0;f<=N;f++){m.g.updateMatrixWorld(true);bones.forEach((b,i)=>{b.getWorldPosition(v);P[i].push([v.x,v.y,v.z])});m.mix.update(dt)}
  const avg=P.map(p=>p.reduce((s,q)=>s+q[1],0)/p.length);const idx=[...avg.keys()].sort((a,b)=>avg[a]-avg[b]).slice(0,4);
  const sp2=[];for(const i of idx){const p=P[i];const mn=Math.min(...p.map(q=>q[1]));for(let f=0;f<N;f++){if(p[f][1]<mn+.025&&p[f+1][1]<mn+.025)sp2.push(Math.hypot(p[f+1][0]-p[f][0],p[f+1][2]-p[f][2])/dt)}}
  sp2.sort((a,b)=>a-b);out[sp+':'+cn]={dur:+D.toFixed(2),n:sp2.length,med:+(sp2[sp2.length>>1]||0).toFixed(2),bones:idx.map(i=>bones[i].name).join(',')}}}
console.log('scn STRIDE '+JSON.stringify(out))})()
