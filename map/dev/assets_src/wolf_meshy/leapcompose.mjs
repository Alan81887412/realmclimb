// 用 Meshy 的 跳躍開始＋跳躍循環＋跳躍結束 組成一段往前的飛撲（示範版；正式版的時間與距離照遊戲招式再調）
import fs from 'node:fs';import * as THREE from '/home/claude/lab/node_modules/three/build/three.module.js';
const C=JSON.parse(fs.readFileSync(process.argv[2]));const AIR=+(process.argv[4]||.45),VZ=+(process.argv[5]||4.5),FPS=30;
const S=C.M_wolf_jump_start,L=C.M_wolf_jump_loop,E=C.M_wolf_jump_end,I=C.M_wolf_idle;const names=S.tracks.map(t=>t.name);
const interp=(c)=>{const m={};for(const k of THREE.AnimationClip.parse(c).tracks)m[k.name]=k.createInterpolant();return n=>t=>Array.from(m[n].evaluate(t))};
const gs=interp(S),gl=interp(L),ge=interp(E),gi=interp(I);const rs1=gs('root.position')(S.duration),rl0=gl('root.position')(0);
const off0=[rs1[0]-rl0[0],rs1[1]-rl0[1],rs1[2]-rl0[2]];   // 起跳結束時，身體比「空中循環」的基準高多少、前多少
const PRE=.3;   // 預備：從待機淡入起跳第一格
const T1=PRE+S.duration,T2=T1+AIR,T3=T2+E.duration,N=Math.round(T3*FPS);const zl=off0[2]+VZ*AIR;const tracks=names.map(n=>({name:n,type:n.endsWith('quaternion')?'quaternion':'vector',times:[],values:[]}));
const mixv=(a,b,u,q)=>{if(q){const A=new THREE.Quaternion().fromArray(a),B=new THREE.Quaternion().fromArray(b);return A.slerp(B,u).toArray()}return a.map((x,i)=>x+(b[i]-x)*u)};
for(let i=0;i<=N;i++){const t=i/FPS;for(const tr of tracks){const q=tr.type==='quaternion';let v;
  if(t<PRE){const u=t/PRE,s=u*u*(3-2*u);v=mixv(gi(tr.name)(0),gs(tr.name)(0),s,q)}
  else if(t<T1)v=gs(tr.name)(t-PRE);
  else if(t<T2){const a=(t-T1)/AIR;v=gl(tr.name)((t-T1)%L.duration);const b=mixv(gs(tr.name)(S.duration),v,Math.min(1,a*4),q);v=b;if(tr.name==='root.position'){const p=gl(tr.name)((t-T1)%L.duration);v=[p[0],p[1]+off0[1]*(1-a*a)+.25*4*a*(1-a)*0,p[2]+off0[2]+VZ*(t-T1)]}}
  else{const u=t-T2;v=ge(tr.name)(u);if(tr.name==='root.position')v=[v[0],v[1],v[2]+zl];else if(u<.08){v=mixv(gl(tr.name)(AIR%L.duration),v,u/.08,q)}}
  if(q&&tr.values.length){const p=tr.values.slice(-4);if(p[0]*v[0]+p[1]*v[1]+p[2]*v[2]+p[3]*v[3]<0)v=v.map(x=>-x)}
  tr.times.push(+t.toFixed(4));tr.values.push(...v.map(x=>+x.toFixed(5)))}}
C.M_leap={name:'M_leap',duration:+(N/FPS).toFixed(4),tracks,uuid:'meshy-M_leap',blendMode:2500};fs.writeFileSync(process.argv[3],JSON.stringify(C));console.log('M_leap',C.M_leap.duration,'s 落點前移',zl.toFixed(2),'起跳高度差',off0[1].toFixed(2));
