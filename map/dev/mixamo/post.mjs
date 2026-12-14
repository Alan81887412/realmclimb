// 組合片段後處理：(1) 動作幅度縮小（各骨頭往待機架式靠攏一個比例），(2) 手臂不穿進身體（手肘、手腕被推到軀幹外），(3) 量腳滑
// 用法：node post.mjs <片段.json> <root.json> <待機來源 retarget.json> <輸出片段.json> <輸出 root.json> [幅度=0.7]
import fs from 'node:fs';import * as THREE from '/home/claude/lab/node_modules/three/build/three.module.js';
const [,,fc,fr,fm,oc,or_,ampS]=process.argv;const AMP=+(ampS||.7);const HR=JSON.parse(fs.readFileSync('hero_rest.json'));const CJ=JSON.parse(fs.readFileSync(fc));const key=Object.keys(CJ)[0];const RJ=JSON.parse(fs.readFileSync(fr));const MX=JSON.parse(fs.readFileSync(fm));
// 舊測試身體骨架（片段所在的空間）
const B={};for(const n in HR){const b=new THREE.Bone();b.name=n;B[n]=b}const top=new THREE.Group();const Mw=n=>new THREE.Matrix4().fromArray(HR[n].M.flat()).transpose();
for(const n in HR){const p=HR[n].par;if(p&&B[p]){B[p].add(B[n]);new THREE.Matrix4().copy(Mw(p)).invert().multiply(Mw(n)).decompose(B[n].position,B[n].quaternion,B[n].scale)}else{top.add(B[n]);Mw(n).decompose(B[n].position,B[n].quaternion,B[n].scale)}}
top.updateMatrixWorld(true);const restW={};for(const n in B)restW[n]=B[n].getWorldQuaternion(new THREE.Quaternion());
const NEU=process.env.NEUTRAL?JSON.parse(fs.readFileSync(process.env.NEUTRAL))[process.env.NEUTRAL_CLIP||'Sword_Idle']:Object.assign({},MX['SS idle (4)'],{hipRaw:undefined});const idleC=THREE.AnimationClip.parse(NEU);/* 往哪個姿勢靠攏：預設 Mixamo 待機；NEUTRAL 可指定遊戲現用的持劍待機 */const idle={};for(const k of idleC.tracks)idle[k.name]=Array.from(k.createInterpolant().evaluate(0));
const C=CJ[key];const T=C.tracks[0].times,N=T.length;const tr={};for(const t of C.tracks)tr[t.name]=t;
// (1) 幅度：右手（揮劍）保留最多，左手收最多
const keep=n=>/Right(Shoulder|Arm|ForeArm|Hand)/.test(n)?Math.min(1,AMP+.2):/Left(Shoulder|Arm|ForeArm|Hand)/.test(n)?Math.min(AMP,+(process.env.LARM||AMP-.08)):AMP;const edge=t=>process.env.NEUTRAL?Math.max(1-Math.min(1,t/.1),Math.max(0,Math.min(1,(t-RJ.end)/(RJ.total-RJ.end)))):0;const sm=u=>u*u*(3-2*u);
const qa=new THREE.Quaternion(),qb=new THREE.Quaternion();
for(const t of C.tracks){const k=keep(t.name),id=idle[t.name];if(!id)continue;if(t.type==='quaternion'){for(let i=0;i<N;i++){qa.fromArray(id);qb.fromArray(t.values,i*4);if(qa.dot(qb)<0)qb.set(-qb.x,-qb.y,-qb.z,-qb.w);qa.slerp(qb,k*(1-sm(edge(T[i])))).toArray(t.values,i*4)}}else for(let i=0;i<N;i++)for(const a of[0,1])t.values[i*3+a]=id[a]+(t.values[i*3+a]-id[a])*k*(1-sm(edge(T[i])))}
const root=RJ.root.map(v=>v*AMP);
// 把一格的姿勢套到骨架
const setPose=i=>{for(const n in tr){const [bn,prop]=n.split('.');const b=B[bn];if(!b)continue;if(prop==='quaternion')b.quaternion.fromArray(tr[n].values,i*4);else b.position.fromArray(tr[n].values,i*3)}top.updateMatrixWorld(true)};
const wp=n=>B['mixamorig'+n].getWorldPosition(new THREE.Vector3());
// (2) 手臂避開軀幹：軀幹當成橢圓柱（髖→頸），半寬 a、半深 b（含手的粗細）
const push=(P,A_=.17,B_=.145)=>{const h=wp('Hips'),nk=wp('Neck');const ax=nk.clone().sub(h),L=ax.length();ax.normalize();let s=P.clone().sub(h).dot(ax);if(s<-.02||s>L+.02)return null;s=Math.max(0,Math.min(L,s));const c=h.clone().addScaledVector(ax,s);
 const D=B.mixamorigSpine1.getWorldQuaternion(new THREE.Quaternion()).multiply(restW.mixamorigSpine1.clone().invert());const rx=new THREE.Vector3(1,0,0).applyQuaternion(D),fz=new THREE.Vector3(0,0,1).applyQuaternion(D);const v=P.clone().sub(c),x=v.dot(rx),z=v.dot(fz),val=(x/A_)**2+(z/B_)**2;if(val>=1)return null;
 const k=1.03/Math.sqrt(Math.max(val,1e-4));let nx=x*k,nz=z*k;if(val<.02){nx=0;nz=B_}return P.clone().addScaledVector(rx,nx-x).addScaledVector(fz,nz-z)};
const rot=(bone,from,to)=>{const o=bone.getWorldPosition(new THREE.Vector3());const a=from.clone().sub(o).normalize(),b=to.clone().sub(o).normalize();const corr=new THREE.Quaternion().setFromUnitVectors(a,b);const pw=bone.parent.getWorldQuaternion(new THREE.Quaternion()),w=bone.getWorldQuaternion(new THREE.Quaternion());bone.quaternion.copy(pw.invert().multiply(corr).multiply(w));top.updateMatrixWorld(true)};
const ARMS=[['Left','mixamorigLeftArm','mixamorigLeftForeArm'],['Right','mixamorigRightArm','mixamorigRightForeArm']];const delta={};let nfix=0;
for(const [,u,f] of ARMS){delta[u]=[];delta[f]=[]}
for(let i=0;i<N;i++){setPose(i);for(const [S,u,f] of ARMS){const u0=B[u].quaternion.clone(),f0=B[f].quaternion.clone();let hit=0;
  for(let it=0;it<8;it++){const e=wp(S+'ForeArm'),te=push(e,.15,.12);if(te){rot(B[u],e,te);hit=1}const hd=wp(S+'Hand'),th=push(hd);if(th){rot(B[f],hd,th);hit=1}if(!te&&!th)break}
  nfix+=hit;delta[u].push(u0.clone().invert().multiply(B[u].quaternion));delta[f].push(f0.clone().invert().multiply(B[f].quaternion))}}
// 修正量對時間做平滑（前後各 4 格），避免手臂突然彈開
for(const bn in delta){const D=delta[bn],t=tr[bn+'.quaternion'];for(let i=0;i<N;i++){let x=0,y=0,z=0,w=0;for(let j=-4;j<=4;j++){const q=D[Math.max(0,Math.min(N-1,i+j))],g=Math.exp(-j*j/8),s=q.w<0?-1:1;x+=q.x*g*s;y+=q.y*g*s;z+=q.z*g*s;w+=q.w*g*s}
  const dq=new THREE.Quaternion(x,y,z,w).normalize();qa.fromArray(t.values,i*4).multiply(dq);if(i){const p=t.values;if(p[i*4-4]*qa.x+p[i*4-3]*qa.y+p[i*4-2]*qa.z+p[i*4-1]*qa.w<0)qa.set(-qa.x,-qa.y,-qa.z,-qa.w)}qa.toArray(t.values,i*4)}}
// 第二輪：平滑後殘餘的小穿入直接補掉（修正量小，不會彈）
for(let i=0;i<N;i++){setPose(i);for(const [S,u,f] of ARMS){for(let it=0;it<8;it++){const e=wp(S+'ForeArm'),te=push(e,.15,.12);if(te)rot(B[u],e,te);const hd=wp(S+'Hand'),th=push(hd);if(th)rot(B[f],hd,th);if(!te&&!th)break}
  for(const bn of[u,f]){const t=tr[bn+'.quaternion'];qa.copy(B[bn].quaternion);if(i){const p=t.values;if(p[i*4-4]*qa.x+p[i*4-3]*qa.y+p[i*4-2]*qa.z+p[i*4-1]*qa.w<0)qa.set(-qa.x,-qa.y,-qa.z,-qa.w)}qa.toArray(t.values,i*4)}}}
// 進出待機的淡入淡出：讓前腳（左腳）踩在原地，身體位置跟著補
{const zl=[];for(let i=0;i<N;i++){setPose(i);zl.push(wp('LeftToeBase').z)}const i0=T.findIndex(t=>t>=.1),i3=T.findIndex(t=>t>=RJ.end);
 for(let i=i0-1;i>=0;i--)root[i]=root[i0]+(zl[i0]-zl[i]);const sh=root[0];for(let i=0;i<N;i++)root[i]-=sh;for(let i=i3+1;i<N;i++)root[i]=root[i3]+(zl[i3]-zl[i])}
// (3) 腳滑與殘餘穿入
let pen=0;const feet=[];for(let i=0;i<N;i++){setPose(i);for(const [S] of ARMS)if(push(wp(S+'Hand'),.165,.14)||push(wp(S+'ForeArm'),.145,.115))pen++;feet.push(['LeftToeBase','RightToeBase'].map(n=>{const p=wp(n);return [p.x,p.y,p.z+root[i]]}))}
const slide=k=>{const lo=Math.min(...feet.map(f=>f[k][1]));let s=0,n=0;for(let i=1;i<N;i++)if(feet[i][k][1]<lo+.03&&feet[i-1][k][1]<lo+.03){s+=Math.hypot(feet[i][k][0]-feet[i-1][k][0],feet[i][k][2]-feet[i-1][k][2]);n++}return (s*100).toFixed(1)+' cm／'+n+' 格'};
if(process.env.PH){const ph=[[0,.1,'待機→第一刀'],[.1,.39,'第一刀'],[.39,.83,'第二刀'],[.83,1.47,'第三刀'],[1.47,1.78,'回待機']];for(const[a,b,nm]of ph){const o=[0,1].map(k=>{const lo=Math.min(...feet.map(f=>f[k][1]));let s=0,n=0;for(let i=1;i<N;i++)if(T[i]>a&&T[i]<=b&&feet[i][k][1]<lo+.03&&feet[i-1][k][1]<lo+.03){s+=Math.hypot(feet[i][k][0]-feet[i-1][k][0],feet[i][k][2]-feet[i-1][k][2]);n++}return (s*100).toFixed(1)+'cm/'+n});console.log('  ',nm,'左',o[0],'右',o[1])}}
for(const t of C.tracks)t.values=Array.from(t.values).map(v=>+(+v).toFixed(5));C.uuid=THREE.MathUtils.generateUUID();fs.writeFileSync(oc,JSON.stringify(CJ));fs.writeFileSync(or_,JSON.stringify(Object.assign({},RJ,{root:root.map(v=>+v.toFixed(4))})));
console.log(`幅度 ${AMP}｜手臂修正 ${nfix} 格次，平滑後仍穿入 ${pen} 格次｜腳滑 左 ${slide(0)}　右 ${slide(1)}｜root 最後 ${root[N-1].toFixed(2)} m`);
