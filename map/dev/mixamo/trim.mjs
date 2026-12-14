// 把選定的 Mixamo 片段裁成「起手→命中→收招」一段，換成遊戲招式用的片段名，並輸出各片段的命中時刻（HCLIP）
// 用法：node trim.mjs <retarget 輸出.json> <輸出.json>
// 12-14 依 Astra 審查附錄 A 改寫：
//   視窗：起手長度 ≈ 遊戲命中時間 × 1.25（原本壓縮 2.2 倍，起手看起來抽搐），收招長度配合遊戲剩餘時間（atkClipT 只播剩餘的 80%）
//   A3 髖部：不再把整段固定在起點，改為扣掉視窗內的淨位移、保留重心晃動（限制在 ±0.15）；所有攻擊的起點都對齊待機架式的髖部位置，連段換刀不會側跳
//   A4 直劈：上半身用跳劈、下半身用 attack (3) 的弓步踏前；脊椎改算「保留原上半身的世界朝向」，不再把原本的區域旋轉直接套到新的骨盆上
//       髖部 = 下半身來源的實際位移 − 遊戲角色本身的位移（step 衝量），讓支撐腳在世界裡踩住不滑
import fs from 'node:fs';import * as THREE from '/home/claude/lab/node_modules/three/build/three.module.js';
const MX=JSON.parse(fs.readFileSync(process.argv[2]));const OUT=process.argv[3];const FPS=30;const UNIT=1.0288;   // 片段單位 → 世界公尺（創角身體 hipK）
// 遊戲招式（js/core.js MOVESET['1h'] 對應的 M1H）：dur 招式時間、hit 命中時間、step 起手衝量（m/s，衰減 e^-9t）
const PICK={
 '1H_Melee_Attack_Slice_Diagonal':{src:'SS slash',imp:.583,game:[.38,.15]},
 '1H_Melee_Attack_Slice_Horizontal':{src:'SS attack (2)',imp:.6,game:[.38,.15]},
 '1H_Melee_Attack_Chop':{src:'SS attack',imp:1.158,game:[.52,.22],step:5.5,leg:{src:'SS attack (3)',t0:0,t1:.33}},
 '1H_Melee_Attack_Stab':{src:'SS attack (4)',imp:.425,game:[.5,.24]},
 'Unarmed_Melee_Attack_Kick':{src:'SS kick',imp:.367,game:[.46,.2]},
 'Sword_Idle':{src:'SS idle (4)'},'Hit_Light':{src:'SS impact'},'Hit_Heavy':{src:'SS impact (2)'}};
const WIND=1.25,RECOV=1.1,LIM=.15;
const LOWER=/^mixamorig(Hips|LeftUpLeg|LeftLeg|LeftFoot|LeftToeBase|LeftToe_End|RightUpLeg|RightLeg|RightFoot|RightToeBase|RightToe_End)\.(quaternion|position)$/;
const r4=v=>Math.round(v*1e4)/1e4;const soft=d=>LIM*Math.tanh(d/LIM);
const clips={};const get=n=>clips[n]||(clips[n]=THREE.AnimationClip.parse(Object.assign({},MX[n],{hipRaw:undefined})));
const raw=(n,t)=>{const H=MX[n].hipRaw,D=MX[n].duration,f=Math.max(0,Math.min(H.length-1,t/D*(H.length-1))),i=Math.min(H.length-2,Math.floor(f)),u=f-i;return [0,1,2].map(k=>H[i][k]+(H[i+1][k]-H[i][k])*u)};
const samp=(c,name,t)=>{const tr=c.tracks.find(x=>x.name===name);return tr?Array.from(tr.createInterpolant().evaluate(t)):null};
const idle=get('SS idle (4)');const anc=samp(idle,'mixamorigHips.position',0);   // 待機架式的髖部位置：所有攻擊的起點、終點都回到這裡
const res={},hc={};
for(const[name,P]of Object.entries(PICK)){const c=get(P.src);let t0=0,t1=c.duration;
 if(P.game){const[dur,hit]=P.game;t0=Math.max(0,P.imp-hit*WIND);t1=Math.min(c.duration,P.imp+(dur-hit)*RECOV/.8)}
 const D=t1-t0,N=Math.max(1,Math.round(D*FPS));const L=P.leg&&get(P.leg.src);
 const tL=t=>{const u=Math.min(1,(t-t0)/(P.imp-t0));return P.leg.t0+(P.leg.t1-P.leg.t0)*(u<1?u:1)};   // 下半身：起手段對到弓步踏前，命中後停在踏穩的姿勢
 const gameT=t=>{const[dur,hit]=P.game;return t<=P.imp?(t-t0)/(P.imp-t0)*hit:hit+(t-P.imp)/((t1-P.imp)*.8)*(dur-hit)};   // 片段時間 → 遊戲時間（atkClipT 的反函數）
 const rootDisp=t=>P.step?P.step/9*(1-Math.exp(-9*gameT(t)))/UNIT:0;
 const tracks=[];const byName={};
 for(const tr of c.tracks){const useL=L&&LOWER.test(tr.name);const src=useL?(L.tracks.find(x=>x.name===tr.name)||tr):tr;const I=src.createInterpolant(),times=[],vals=[];
  for(let i=0;i<=N;i++){const t=t0+D*i/N;times.push(r4(D*i/N));const v=Array.from(I.evaluate(useL&&src!==tr?tL(t):t));
   if(src.ValueTypeName==='quaternion'&&vals.length>=4){const p=vals.slice(-4);if(p[0]*v[0]+p[1]*v[1]+p[2]*v[2]+p[3]*v[3]<0)for(let k=0;k<4;k++)v[k]=-v[k]}vals.push(...v)}
  const o={name:tr.name,type:src.ValueTypeName,times,values:vals};tracks.push(o);byName[tr.name]=o}
 // A4：直劈換腿後，脊椎區域旋轉 = 新骨盆⁻¹ × 原骨盆 × 原脊椎，胸口世界朝向和跳劈一樣
 if(L){const sp=byName['mixamorigSpine.quaternion'],hp=byName['mixamorigHips.quaternion'],hu=c.tracks.find(x=>x.name==='mixamorigHips.quaternion').createInterpolant();const a=new THREE.Quaternion(),b=new THREE.Quaternion(),s=new THREE.Quaternion();
  for(let i=0;i<=N;i++){const t=t0+D*i/N;a.fromArray(hp.values,i*4).invert();b.fromArray(Array.from(hu.evaluate(t)));s.fromArray(sp.values,i*4);s.premultiply(b).premultiply(a).toArray(sp.values,i*4)}
  for(let i=4;i<sp.values.length;i+=4){const p=sp.values.slice(i-4,i);if(p[0]*sp.values[i]+p[1]*sp.values[i+1]+p[2]*sp.values[i+2]+p[3]*sp.values[i+3]<0)for(let k=0;k<4;k++)sp.values[i+k]*=-1}}
 // A3：髖部水平位置
 const hpTr=byName['mixamorigHips.position'];if(P.game){const hs=L?P.leg.src:P.src,tt=t=>L?tL(t):t,h0=raw(hs,tt(t0)),h1=raw(hs,tt(t1));
  for(let i=0;i<=N;i++){const t=t0+D*i/N,u=i/N,h=raw(hs,tt(t));let dx=h[0]-h0[0],dz=h[2]-h0[2];
   if(P.step){dz-=rootDisp(t);if(t>P.imp){const w=Math.min(1,(t-P.imp)/((t1-P.imp)*.8));dz*=1-w*w*(3-2*w)}dx=soft(dx)}   /* 命中後收招期間，身體慢慢追回角色位置（收招結束時剛好對齊，接待機不滑） */else{dx=soft(dx-(h1[0]-h0[0])*u);dz=soft(dz-(h1[2]-h0[2])*u)}   // 有踏步：扣掉角色自己的位移（腳踩住）；原地招式：扣掉淨位移、保留晃動
   hpTr.values[i*3]=anc[0]+dx;hpTr.values[i*3+2]=anc[2]+dz}}
 for(const o of tracks)o.values=o.values.map(r4);
 res[name]={name,duration:r4(D),tracks,uuid:THREE.MathUtils.generateUUID(),blendMode:2500};if(P.game)hc[name]=r4(P.imp-t0);
 console.log(name.padEnd(34),'window',t0.toFixed(3),t1.toFixed(3),'imp',P.imp,P.step?'endOffset '+(hpTr.values[N*3+2]-anc[2]).toFixed(3):'')}
fs.writeFileSync(OUT,JSON.stringify(res));console.log('HCLIP',JSON.stringify(hc));
