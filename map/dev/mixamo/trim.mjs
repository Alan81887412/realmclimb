// 把選定的 Mixamo 片段裁成「起手→命中→收招」一段，換成遊戲招式用的片段名，並輸出各片段的命中時刻（HCLIP）
import fs from 'node:fs';import * as THREE from '/home/claude/lab/node_modules/three/build/three.module.js';
const MX=JSON.parse(fs.readFileSync('mx_all.json'));const OUT=process.argv[2];
const PICK={   // 遊戲片段名: [Mixamo 片段, 裁切起點, 終點, 命中時刻]（秒，命中時刻由右手／右腳速度峰值量得）
 '1H_Melee_Attack_Slice_Diagonal':['SS slash',.25,.95,.583],
 '1H_Melee_Attack_Slice_Horizontal':['SS attack (2)',.25,.95,.6],
 '1H_Melee_Attack_Chop':['SS attack',.75,1.65,1.158],
 '1H_Melee_Attack_Stab':['SS attack (4)',.1,.8,.425],
 'Unarmed_Melee_Attack_Kick':['SS kick',.05,.95,.367],
 'Sword_Idle':['SS idle (4)',0,null,null],
 'Hit_Light':['SS impact',0,null,null],
 'Hit_Heavy':['SS impact (2)',0,null,null]};
const res={},hc={};const LEGSRC={'1H_Melee_Attack_Chop':'SS idle (4)'};   // 直劈：上半身用跳劈，腿和髖用待機架式（站穩劈下，不跳）
const LEGRE=/(Hips|UpLeg|Leg|Foot|ToeBase|Toe_End)\.(quaternion|position)$/;const r4=v=>Math.round(v*1e4)/1e4;
for(const[name,[src,t0,t1,imp]]of Object.entries(PICK)){const c=THREE.AnimationClip.parse(MX[src]);const e=t1===null?c.duration:t1,D=e-t0,N=Math.round(D*30);const tracks=[];
 const lc=LEGSRC[name]&&THREE.AnimationClip.parse(MX[LEGSRC[name]]);
 for(const t0r of c.tracks){const t=lc&&LEGRE.test(t0r.name)?(lc.tracks.find(x=>x.name===t0r.name)||t0r):t0r;const fixed=t!==t0r;const I=t.createInterpolant(),times=[],vals=[];for(let i=0;i<=N;i++){const tt=fixed?0:t0+D*i/N;times.push(r4(D*i/N));const v=Array.from(I.evaluate(tt));
   if(t.ValueTypeName==='quaternion'&&vals.length>=4){const p=vals.slice(-4);if(p[0]*v[0]+p[1]*v[1]+p[2]*v[2]+p[3]*v[3]<0)for(let k=0;k<4;k++)v[k]=-v[k]}vals.push(...v.map(r4))}
  if(/Hips\.position$/.test(t.name)&&imp!==null&&!fixed){const x0=vals[0],z0=vals[2];for(let i=0;i<vals.length;i+=3){vals[i]=x0;vals[i+2]=z0}}   // 攻擊片段：髖部水平位置固定（往前衝的位移交給遊戲的 step／lunge），只留上下起伏，避免身體離開角色位置
  tracks.push({name:t.name,type:t.ValueTypeName,times,values:vals})}
 res[name]={name,duration:r4(D),tracks,uuid:THREE.MathUtils.generateUUID(),blendMode:2500};if(imp!==null)hc[name]=r4(imp-t0)}
fs.writeFileSync(OUT,JSON.stringify(res));console.log(JSON.stringify(hc));
