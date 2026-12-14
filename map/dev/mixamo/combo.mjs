// 三連擊組合片段（示範根運動）：slash → slash (3)（從揮回來那一段切入）→ slash (4)（從落地劈那一段切入）
// 身體前進量另外輸出成 root 曲線；片段裡髖部只留上下與左右。root + 片段 = 原始動作，所以片段內腳不會滑。
// 用法：node combo.mjs <retarget 輸出.json> <輸出片段.json> <輸出 root 曲線.json>
import fs from 'node:fs';import * as THREE from '/home/claude/lab/node_modules/three/build/three.module.js';
const MX=JSON.parse(fs.readFileSync(process.argv[2]));const HZ=60,SC=.589,LIM=.15;const soft=d=>LIM*Math.tanh(d/LIM),sm=u=>{u=Math.max(0,Math.min(1,u));return u*u*(3-2*u)};
const mk=n=>{const c=THREE.AnimationClip.parse(Object.assign({},MX[n],{hipRaw:undefined}));const I={};for(const k of c.tracks)I[k.name]=k.createInterpolant();const H=MX[n].hipRaw,D=MX[n].duration;
 return {names:c.tracks.map(k=>k.name),get:(nm,t)=>Array.from(I[nm].evaluate(Math.max(0,Math.min(D,t)))),raw:t=>{const f=Math.max(0,Math.min(H.length-1,t/D*(H.length-1))),i=Math.min(H.length-2,Math.floor(f)),u=f-i;return [0,1,2].map(k=>H[i][k]+(H[i+1][k]-H[i][k])*u)}}};
const idle=mk('SS idle (4)'),A=mk('SS slash'),B=mk('SS slash (3)'),C=mk('SS slash (4)');const anc=idle.get('mixamorigHips.position',0);
// 遊戲時間表（秒）：第一刀命中 .22、可接下一刀 .39；第二刀命中 .25、可接 .44；第三刀命中 .30、結束 .64；回待機 .3
const T1=.39,T2=T1+.44,T3=T2+.64,T4=T3+.3;const HIT=[.22,T1+.25,T2+.30];
const cA=t=>.36+t;                                                    // slash：原速，命中在片段 .58
const cB=t=>{const u=t-T1;return u<.25?.47+u/.25*.34:.81+(u-.25)};      // slash (3)：.47 切入（右腳正在往前踏），命中在 .81
const cC=t=>{const u=t-T2;return u<.15?1.18:u<.30?1.18+(u-.15)/.15*.12:1.30+(u-.30)};   // slash (4)：1.18 切入（騰空舉劍），命中在 1.30
const segs=[{c:A,ct:cA,t0:0,bl:.08,e:1.0},{c:B,ct:cB,t0:T1,bl:.12,e:.47},{c:C,ct:cC,t0:T2,bl:.15,e:1.18}];
// root 前進量：各段 = 位移基準 + 片段原始髖部前進；接段時讓踩在地上的腳位置連續
const offA=-A.raw(cA(0))[2];const LfA=.67*SC,LfB=.44*SC;const offB=offA+(LfA-LfB);   // 第一刀→第二刀：左腳踩住不動
const rA=t=>offA+A.raw(cA(t))[2],rB=t=>offB+B.raw(cB(t))[2];const HOP=.30;            // 第三刀起手是小跳，騰空期間再往前帶 0.30
const offC=rB(T2)-C.raw(1.18)[2];const rC=t=>offC+C.raw(cC(t))[2]+HOP*sm((t-T2)/.28);
const rootOf=[rA,rB,rC];const names=A.names;const N=Math.round(T4*HZ);const tracks=names.map(n=>({name:n,type:n.endsWith('quaternion')?'quaternion':'vector',times:[],values:[]}));const ROOT=[];
const lerp=(a,b,u,q)=>q?new THREE.Quaternion().fromArray(a).slerp(new THREE.Quaternion().fromArray(b),u).toArray():a.map((x,i)=>x+(b[i]-x)*u);
const pose=(s,nm,t)=>{const S=segs[s];if(nm==='mixamorigHips.position'){const r=S.c.raw(S.ct(t)),r0=S.c.raw(S.e);return [anc[0]+soft(r[0]-r0[0]),r[1],anc[2]]}return S.c.get(nm,S.ct(t))};
const ipose=nm=>nm==='mixamorigHips.position'?anc:idle.get(nm,0);
for(let i=0;i<=N;i++){const t=i/HZ;const s=t<T1?0:t<T2?1:2;const S=segs[s];const w=t>=T3?0:sm((t-S.t0)/S.bl);const wi=t>=T3?sm((t-T3)/(T4-T3)):0;const tc=Math.min(t,T3);
 let R;if(t>=T3)R=rC(T3);else if(s===0)R=w*rA(t);else R=rootOf[s-1](t)+(rootOf[s](t)-rootOf[s-1](t))*w;ROOT.push(+R.toFixed(4));
 for(const tr of tracks){const q=tr.type==='quaternion';let v=pose(s,tr.name,tc);if(t<T3&&w<1){const p=s===0?ipose(tr.name):pose(s-1,tr.name,t);v=lerp(p,v,w,q)}if(wi>0)v=lerp(v,ipose(tr.name),wi,q);
  if(q&&tr.values.length){const p=tr.values.slice(-4);if(p[0]*v[0]+p[1]*v[1]+p[2]*v[2]+p[3]*v[3]<0)v=v.map(x=>-x)}tr.times.push(+t.toFixed(4));tr.values.push(...v.map(x=>+x.toFixed(5)))}}
const out={COMBO3:{name:'COMBO3',duration:+(N/HZ).toFixed(4),tracks,uuid:THREE.MathUtils.generateUUID(),blendMode:2500}};fs.writeFileSync(process.argv[3],JSON.stringify(out));fs.writeFileSync(process.argv[4],JSON.stringify({hz:HZ,root:ROOT,hit:HIT,chain:[T1,T2],end:T3,total:T4}));
console.log('長度',T4.toFixed(2),'命中',HIT.map(x=>x.toFixed(2)).join(' / '),'| root 前進：第一刀命中',ROOT[Math.round(HIT[0]*HZ)],'第二刀',ROOT[Math.round(HIT[1]*HZ)],'第三刀',ROOT[Math.round(HIT[2]*HZ)],'最後',ROOT[N]);
