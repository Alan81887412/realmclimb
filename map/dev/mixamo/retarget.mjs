// Mixamo（X Bot T-pose）動作 → 舊測試身體（hero.json）空間的片段；之後地圖 heroSet 會再用 rtClip 轉到創角身體
// 用法：node retarget.mjs <FBX 資料夾> <輸出.json>　環境變數 FPS（預設 30）
// 12-14 依 Astra 審查附錄 A 修正：
//   A1 靜止姿勢改用 xbot_rest.json（X Bot 綁定表），並檢查每個 FBX 的場景姿勢和綁定表一致，不一致就停（避免把第一格當靜止姿勢吃掉）
//   A2 單次播放、末格保持：原本循環播放，取到片尾會讀回第一格，原地化的基準線因此失效（跳劈整段往前 2 m 沒扣掉）
//   A3 髖部比例改用「髖到腳踝」的高度比，原地化只扣頭尾連線、保留起始偏移
import fs from 'node:fs';import path from 'node:path';import * as THREE from '/home/claude/lab/node_modules/three/build/three.module.js';import {FBXLoader} from './FBXLoaderDbg.js';
const HR=JSON.parse(fs.readFileSync('hero_rest.json')),XR=JSON.parse(fs.readFileSync('xbot_rest.json'));const SRC=process.argv[2],OUT=process.argv[3];const FPS=+(process.env.FPS||30);
const files=fs.readdirSync(SRC).filter(f=>f.endsWith('.fbx')&&!/X Bot/.test(f)).sort();const res={};const info=[];
const q=new THREE.Quaternion(),p=new THREE.Vector3(),s=new THREE.Vector3();const r4=v=>Math.round(v*1e4)/1e4;
const ang=(a,b)=>2*Math.acos(Math.min(1,Math.abs(a.dot(b))))*180/Math.PI;
const XQ={};for(const n in XR)XQ[n]=new THREE.Quaternion().fromArray(XR[n].q);
const xFoot=(XR.mixamorigLeftFoot.p[1]+XR.mixamorigRightFoot.p[1])/2,hFoot=(HR.mixamorigLeftFoot.p[1]+HR.mixamorigRightFoot.p[1])/2;
const sc=(HR.mixamorigHips.p[1]-hFoot)/(XR.mixamorigHips.p[1]-xFoot);   // 腳踝到髖的高度比（不假設腳底在零平面）
const names=Object.keys(HR).filter(n=>XR[n]);   // 舊身體和 X Bot 都有的骨頭
const C={};for(const n of names)C[n]=XQ[n].clone().invert().multiply(new THREE.Quaternion().fromArray(HR[n].q));
const Mp=new THREE.Matrix4().fromArray(HR[HR.mixamorigHips.par].M.flat()).transpose().invert();
for(const f of files){const b=fs.readFileSync(path.join(SRC,f));const o=new FBXLoader().parse(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');const a=o.animations[0];if(!a){info.push(f+' no anim');continue}
 const B={};o.traverse(x=>{if(x.isBone&&!B[x.name])B[x.name]=x});o.updateMatrixWorld(true);
 let worst=0,wn='';for(const n of names){if(!B[n])throw new Error(f+' 缺骨頭 '+n);if(/(4|_End)$/.test(n))continue;B[n].matrixWorld.decompose(p,q,s);const d=ang(q,XQ[n]);if(d>worst){worst=d;wn=n}}   // 末端骨（指尖、頭頂）沒有子骨，方向不影響姿勢，不檢查
 if(worst>5)throw new Error(f+' 場景靜止姿勢和 X Bot 綁定表不同：'+wn+' 差 '+worst.toFixed(2)+'°');if(worst>.5)info.push('  注意 '+f+' 靜止姿勢差 '+wn+' '+worst.toFixed(2)+'°（用綁定表）');
 const mix=new THREE.AnimationMixer(o);const act=mix.clipAction(a);act.setLoop(THREE.LoopOnce);act.clampWhenFinished=true;act.play();
 const D=a.duration,n=Math.max(1,Math.round(D*FPS)),times=[],Q={},HP=[];for(const k of names)Q[k]=[];
 for(let i=0;i<=n;i++){const t=i===n?D:i*D/n;mix.setTime(0);mix.setTime(t);o.updateMatrixWorld(true);times.push(r4(t));
  const Wt={};for(const k of names){B[k].matrixWorld.decompose(p,q,s);Wt[k]=q.clone().multiply(C[k])}
  for(const k of names){const pn=HR[k].par;const pw=Wt[pn]||new THREE.Quaternion().fromArray(HR[pn].q);const L=pw.clone().invert().multiply(Wt[k]);const last=Q[k].length?Q[k].slice(-4):null;let v=L.toArray();if(last&&(v[0]*last[0]+v[1]*last[1]+v[2]*last[2]+v[3]*last[3])<0)v=v.map(x=>-x);Q[k].push(...v)}
  B.mixamorigHips.getWorldPosition(p);HP.push([p.x,p.y,p.z])}
 // 原地化：水平位移扣掉頭尾連線（保留晃動和起始偏移）；高度：腳踝高 + (髖高 − 腳踝高) × 比例
 const h0=HP[0],h1=HP[n],rx=XR.mixamorigHips.p;const PV=[];
 for(let i=0;i<=n;i++){const u=i/n,w=new THREE.Vector3((HP[i][0]-(h1[0]-h0[0])*u-rx[0])*sc+HR.mixamorigHips.p[0],hFoot+(HP[i][1]-xFoot)*sc,(HP[i][2]-(h1[2]-h0[2])*u-rx[2])*sc+HR.mixamorigHips.p[2]);w.applyMatrix4(Mp);PV.push(r4(w.x),r4(w.y),r4(w.z))}
 const tracks=[{name:'mixamorigHips.position',type:'vector',times,values:PV}];for(const k of names)tracks.push({name:k+'.quaternion',type:'quaternion',times,values:Q[k].map(r4)});
 const key=f.replace(/\.fbx$/,'').replace(/^sword and shield /,'SS ');
 // 另存原始髖部軌跡（舊身體尺度、未原地化），給 trim 拆前進、側移和起伏用
 res[key]={name:key,duration:r4(D),tracks,uuid:THREE.MathUtils.generateUUID(),blendMode:2500,hipRaw:HP.map(v=>[r4((v[0]-rx[0])*sc),r4(hFoot+(v[1]-xFoot)*sc),r4((v[2]-rx[2])*sc)])};   // uuid 必填：three.js 用 uuid 快取動作
 info.push(key+' '+D.toFixed(2)+'s move '+((h1[0]-h0[0])*sc).toFixed(2)+','+((h1[2]-h0[2])*sc).toFixed(2)+' m')}
fs.writeFileSync(OUT,JSON.stringify(res));console.log('比例 '+sc.toFixed(5)+'\n'+info.join('\n'));
