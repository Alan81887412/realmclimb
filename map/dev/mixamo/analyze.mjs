// 攻擊候選分析：命中時刻（右手相對髖部速度峰值）、起手／收招時刻、起手與收招時的手位置與前腳、揮擊方向、整段與命中前的身體位移
// 用法：SRC=資料夾 node analyze.mjs "檔名（不含 .fbx）" ...
import fs from 'node:fs';import path from 'node:path';import * as THREE from '/home/claude/lab/node_modules/three/build/three.module.js';import {FBXLoader} from './FBXLoaderDbg.js';
const SRC=process.env.SRC,HZ=120,out={};
for(const f of process.argv.slice(2)){const b=fs.readFileSync(path.join(SRC,f+'.fbx'));const o=new FBXLoader().parse(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');const a=o.animations[0];const B={};o.traverse(x=>{if(x.isBone&&!B[x.name])B[x.name]=x});
 const mx=new THREE.AnimationMixer(o);const ac=mx.clipAction(a);ac.setLoop(THREE.LoopOnce);ac.clampWhenFinished=true;ac.play();const D=a.duration,N=Math.round(D*HZ);const g=n=>B['mixamorig'+n].getWorldPosition(new THREE.Vector3()).multiplyScalar(.01);
 const F=[];for(let i=0;i<=N;i++){mx.setTime(0);mx.setTime(Math.min(D,i/HZ));o.updateMatrixWorld(true);F.push({h:g('Hips'),r:g('RightHand'),lf:g('LeftFoot'),rf:g('RightFoot'),lt:g('LeftToeBase'),rt:g('RightToeBase')})}
 const rel=i=>F[i].r.clone().sub(F[i].h);const V=[];for(let i=1;i<=N;i++)V.push(rel(i).distanceTo(rel(i-1))*HZ);
 let bi=6;for(let i=6;i<V.length-6;i++)if(V[i]>V[bi])bi=i;let s=bi;while(s>0&&V[s]>V[bi]*.15)s--;let e=bi;while(e<V.length-1&&V[e]>V[bi]*.15)e++;
 const r2=v=>+v.toFixed(2);const hp=i=>{const p=rel(i);return [r2(p.x),r2(p.y),r2(p.z)]};   // x：角色左(+)右(−)？Mixamo 面向 +z，左手在 +x
 const lead=i=>{const d=F[i].lf.z-F[i].rf.z;return Math.abs(d)<.12?'並':d>0?'左前':'右前'};const dv=rel(Math.min(N,bi+10)).sub(rel(Math.max(0,bi-10)));
 // 腳步：命中前視窗內每隻腳的移動距離（看是不是踏步）
 const step=(k,i0,i1)=>r2(Math.hypot(F[i1][k].x-F[i0][k].x,F[i1][k].z-F[i0][k].z));
 out[f]={dur:r2(D),s:r2(s/HZ),imp:r2(bi/HZ),e:r2(e/HZ),wind:r2((bi-s)/HZ),peak:r2(V[bi]),dir:[r2(dv.x),r2(dv.y),r2(dv.z)],hand_s:hp(s),hand_i:hp(bi),hand_e:hp(e),lead_s:lead(s),lead_i:lead(bi),lead_e:lead(e),hipsFwd_si:r2(F[bi].h.z-F[s].h.z),hipsFwd_all:r2(F[N].h.z-F[0].h.z),stepL_si:step('lf',s,bi),stepR_si:step('rf',s,bi)}}
for(const[k,v]of Object.entries(out))console.log(k.replace('sword and shield ','').padEnd(11),`長${v.dur} 起${v.s} 中${v.imp} 收${v.e} 起手${v.wind}s 峰${v.peak}m/s | 揮向 x${v.dir[0]} y${v.dir[1]} z${v.dir[2]} | 手 起${v.hand_s} 中${v.hand_i} 收${v.hand_e} | 前腳 ${v.lead_s}→${v.lead_i}→${v.lead_e} | 髖前進 起到中${v.hipsFwd_si} 全${v.hipsFwd_all} | 踏步 左${v.stepL_si} 右${v.stepR_si}`);
if(process.env.OUT)fs.writeFileSync(process.env.OUT,JSON.stringify(out));
