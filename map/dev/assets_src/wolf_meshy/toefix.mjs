// 量測並修正腳掌上翹：腳趾骨（frontToe／rearToe）的前向在世界裡的仰角超過上限就壓回去（離線處理片段）
// 用法：node toefix.mjs <片段.json> <輸出.json|-> [上限角度=10]
import fs from 'node:fs';import * as THREE from '/home/claude/lab/node_modules/three/build/three.module.js';
const G=JSON.parse(fs.readFileSync('/home/claude/realmclimb/map/g/wolf.json'));const C=JSON.parse(fs.readFileSync(process.argv[2]));const OUT=process.argv[3],LIM=+(process.argv[4]||10)*Math.PI/180;
const san=n=>n.replace(/[\.\[\]:\/ ]/g,'');const bones=G.nodes.map(n=>{const b=new THREE.Bone();b.name=san(n.name||'');if(n.translation)b.position.fromArray(n.translation);if(n.rotation)b.quaternion.fromArray(n.rotation);if(n.scale)b.scale.fromArray(n.scale);return b});
G.nodes.forEach((n,i)=>(n.children||[]).forEach(c=>bones[i].add(bones[c])));const root=new THREE.Group();bones.filter(b=>!b.parent).forEach(b=>root.add(b));root.updateMatrixWorld(true);
const toes=bones.filter(b=>/Toe[RL]$/.test(b.name));const q=new THREE.Quaternion(),pq=new THREE.Quaternion(),f=new THREE.Vector3(),FW=new THREE.Vector3(0,0,1);
const fl=new Map();for(const t of toes){t.getWorldQuaternion(q);fl.set(t,FW.clone().applyQuaternion(q.clone().invert()))}   // 靜止時朝前的方向，換到腳趾骨自己的座標
const mix=new THREE.AnimationMixer(root);const deg=r=>(r*180/Math.PI).toFixed(0);
for(const name of Object.keys(C)){const clip=THREE.AnimationClip.parse(C[name]);const act=mix.clipAction(clip);mix.stopAllAction();act.reset().play();const rep={};
 for(const t of toes){let tr=clip.tracks.find(x=>x.name===t.name+'.quaternion');if(!tr)continue;
  // 軌道如果只有一個鍵（常數），先展開成和其他軌道一樣的時間
  const ref=clip.tracks.find(x=>x.times.length>1&&x.name.endsWith('.quaternion'));const times=tr.times.length>1?tr.times:(ref?ref.times:tr.times);const vals=new Float32Array(times.length*4);let mx=-9,mn=9,nfix=0;
  for(let i=0;i<times.length;i++){act.time=Math.min(times[i],clip.duration-1e-5);mix.update(0);root.updateMatrixWorld(true);t.getWorldQuaternion(q);f.copy(fl.get(t)).applyQuaternion(q);const pitch=Math.asin(Math.max(-1,Math.min(1,f.y)));mx=Math.max(mx,pitch);mn=Math.min(mn,pitch);
   let out=t.quaternion.clone();if(pitch>LIM){const soft=LIM+(pitch-LIM)*.15;   // 超過上限的部分只留 15%
     const h=Math.hypot(f.x,f.z)||1e-6;const tgt=new THREE.Vector3(f.x/h*Math.cos(soft),Math.sin(soft),f.z/h*Math.cos(soft));const corr=new THREE.Quaternion().setFromUnitVectors(f.clone().normalize(),tgt);t.parent.getWorldQuaternion(pq);out=pq.clone().invert().multiply(corr).multiply(q);nfix++}
   if(i&&(out.x*vals[i*4-4]+out.y*vals[i*4-3]+out.z*vals[i*4-2]+out.w*vals[i*4-1])<0)out.set(-out.x,-out.y,-out.z,-out.w);out.toArray(vals,i*4)}
  rep[t.name]=deg(mn)+'~'+deg(mx)+(nfix?' 修'+nfix:'');const j=C[name].tracks.find(x=>x.name===tr.name);j.times=Array.from(times).map(v=>+v.toFixed(4));j.values=Array.from(vals).map(v=>+v.toFixed(5))}
 console.log(name.padEnd(28),JSON.stringify(rep))}
if(OUT&&OUT!=='-')fs.writeFileSync(OUT,JSON.stringify(C));
