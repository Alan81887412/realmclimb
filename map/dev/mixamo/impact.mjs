// 找每段 Mixamo 揮擊的命中時刻：右手（劍）速度最大的時間點
import fs from 'node:fs';import path from 'node:path';import * as THREE from '/home/claude/lab/node_modules/three/build/three.module.js';import {FBXLoader} from './FBXLoaderDbg.js';
const SRC='/home/claude/work/mixamo_src';const out={};
for(const f of process.argv.slice(2)){const b=fs.readFileSync(path.join(SRC,f+'.fbx'));const o=new FBXLoader().parse(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');const a=o.animations[0];
 let H=null,R=null;o.traverse(x=>{if(x.isBone&&x.name===(process.env.BONE||'mixamorigRightHand')&&!H)H=x;if(x.isBone&&x.name==='mixamorigHips'&&!R)R=x});const mx=new THREE.AnimationMixer(o);mx.clipAction(a).play();
 const N=Math.round(a.duration*120),P=[],V=[],Y=[];const qh=new THREE.Quaternion(),fw=new THREE.Vector3();const p=new THREE.Vector3(),r=new THREE.Vector3();
 for(let i=0;i<=N;i++){mx.setTime(i/120);o.updateMatrixWorld(true);H.getWorldPosition(p);R.getWorldPosition(r);P.push(p.clone().sub(r));R.getWorldQuaternion(qh);fw.set(0,0,1).applyQuaternion(qh);Y.push(Math.round(Math.atan2(fw.x,fw.z)*57.3))}   // 相對髖部，扣掉整個人移動
 for(let i=1;i<P.length;i++)V.push(P[i].distanceTo(P[i-1])*120/100);   // m/s（FBX 單位 cm）
 let bi=6;for(let i=6;i<V.length-6;i++)if(V[i]>V[bi])bi=i;   // 頭尾幾格不算（循環接縫會有跳點）
 // 起手：命中前速度低於峰值 15% 的最後一刻；收招：命中後速度回到 15% 以下的第一刻
 let s=bi;while(s>0&&V[s]>V[bi]*.15)s--;let e=bi;while(e<V.length-1&&V[e]>V[bi]*.15)e++;
 const d0=P[Math.max(0,bi-12)],d1=P[Math.min(P.length-1,bi+12)],dv=d1.clone().sub(d0);out[f]={yaw:[Y[0],Y[s],Y[bi],Y[e],Y[Y.length-1]],dir:[+(-dv.x/100).toFixed(2),+(dv.y/100).toFixed(2),+(dv.z/100).toFixed(2)],handAt:[+(-P[bi].x/100).toFixed(2),+(P[bi].y/100).toFixed(2),+(P[bi].z/100).toFixed(2)],dur:+a.duration.toFixed(3),impact:+(bi/120).toFixed(3),start:+(s/120).toFixed(3),end:+(e/120).toFixed(3),peak:+V[bi].toFixed(1)};}
console.log(JSON.stringify(out,null,1));
