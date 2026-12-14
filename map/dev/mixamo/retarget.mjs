// Mixamo（X Bot T-pose）動作 → 舊測試身體（hero.json）空間的片段；之後地圖 heroSet 會再用 rtClip 轉到創角身體
import fs from 'node:fs';import path from 'node:path';import * as THREE from '/home/claude/lab/node_modules/three/build/three.module.js';import {FBXLoader} from './FBXLoaderDbg.js';
const HR=JSON.parse(fs.readFileSync('hero_rest.json'));const SRC=process.argv[2],OUT=process.argv[3];const FPS=30;
const files=fs.readdirSync(SRC).filter(f=>f.endsWith('.fbx')&&!/X Bot/.test(f)).sort();const res={};const info=[];
const q=new THREE.Quaternion(),p=new THREE.Vector3(),s=new THREE.Vector3(),qi=new THREE.Quaternion();
const r4=v=>Math.round(v*1e4)/1e4;
for(const f of files){const b=fs.readFileSync(path.join(SRC,f));const o=new FBXLoader().parse(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');const a=o.animations[0];if(!a){info.push(f+' no anim');continue}
 const B={};o.traverse(x=>{if(x.isBone&&!B[x.name])B[x.name]=x});o.updateMatrixWorld(true);
 const rest={};for(const n in B){B[n].matrixWorld.decompose(p,q,s);rest[n]={q:q.clone(),p:p.clone()}}
 const names=Object.keys(HR).filter(n=>B[n]);   // 舊身體和 X Bot 都有的骨頭
 const C={};for(const n of names)C[n]=rest[n].q.clone().invert().multiply(new THREE.Quaternion().fromArray(HR[n].q));
 const mix=new THREE.AnimationMixer(o);const act=mix.clipAction(a);act.play();
 const N=Math.max(2,Math.round(a.duration*FPS)+1),times=[],Q={},HP=[];for(const n of names)Q[n]=[];
 const hipY0=rest.mixamorigHips.p.y,sc=HR.mixamorigHips.p[1]/hipY0;
 for(let i=0;i<N;i++){const t=Math.min(a.duration,i/FPS);mix.setTime(t);o.updateMatrixWorld(true);times.push(r4(t));
  const Wt={};for(const n of names){B[n].matrixWorld.decompose(p,q,s);Wt[n]=q.clone().multiply(C[n])}
  for(const n of names){const pn=HR[n].par;const pw=Wt[pn]||new THREE.Quaternion().fromArray(HR[pn].q);const L=pw.clone().invert().multiply(Wt[n]);const last=Q[n].length?Q[n].slice(-4):null;let v=L.toArray();if(last&&(v[0]*last[0]+v[1]*last[1]+v[2]*last[2]+v[3]*last[3])<0)v=v.map(x=>-x);Q[n].push(...v)}
  B.mixamorigHips.getWorldPosition(p);HP.push([p.x*sc,p.y*sc,p.z*sc])}
 // 原地化：水平位移扣掉頭尾連線（保留晃動），起點對齊靜止姿勢的水平位置
 const h0=HP[0],h1=HP[N-1],r0=rest.mixamorigHips.p;const Mp=new THREE.Matrix4().fromArray(HR[HR.mixamorigHips.par].M.flat()).transpose().invert();
 const PV=[];for(let i=0;i<N;i++){const u=i/(N-1),w=new THREE.Vector3(HP[i][0]-(h0[0]+(h1[0]-h0[0])*u)+r0.x*sc*0,HP[i][1],HP[i][2]-(h0[2]+(h1[2]-h0[2])*u));w.x+=HR.mixamorigHips.p[0];w.z+=HR.mixamorigHips.p[2];w.applyMatrix4(Mp);PV.push(r4(w.x),r4(w.y),r4(w.z))}
 const tracks=[{name:'mixamorigHips.position',type:'vector',times,values:PV}];for(const n of names)tracks.push({name:n+'.quaternion',type:'quaternion',times,values:Q[n].map(r4)});
 const key=f.replace(/\.fbx$/,'').replace(/^sword and shield /,'SS ');res[key]={name:key,duration:r4(a.duration),tracks,uuid:THREE.MathUtils.generateUUID(),blendMode:2500};   // uuid 必填：three.js 用 uuid 快取動作，沒有 uuid 的片段會全部對到同一個動作
 info.push(key+' '+a.duration.toFixed(2)+'s move '+(h1[0]-h0[0]).toFixed(2)+','+(h1[2]-h0[2]).toFixed(2))}
fs.writeFileSync(OUT,JSON.stringify(res));console.log(info.join('\n'));
