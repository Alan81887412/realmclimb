(async()=>{const d=__dbg;for(let i=0;i<200&&!(d.CB&&d.CB.sword&&d.CB.sword.userData.tipY&&d.CB.sword.children[0]&&d.CB.sword.children[0].geometry.attributes.position.count>500);i++)await new Promise(o=>setTimeout(o,1000));
d.manual(true);d.teleport(470,243);d.frame(10,1/30);
const V=d.camera.position.constructor;const by={};d.heroRoot.traverse(o=>{if(o.isBone)by[o.name.replace('mixamorig','')]=o});
const wp=n=>by[n].getWorldPosition(new V());
const segD=(p,a,b)=>{const ab=b.clone().sub(a),t=Math.max(0,Math.min(1,p.clone().sub(a).dot(ab)/ab.lengthSq()));return p.distanceTo(a.clone().add(ab.multiplyScalar(t)))};
const S=d.CB.sword;const res={};
const run=async(name,start,n)=>{start();let pen=0,worst=0,frames=[];for(let f=0;f<n;f++){d.frame(1,1/30);d.heroRoot.updateMatrixWorld(true);
  const hips=wp('Hips'),ch=wp('Spine2'),neck=wp('Neck'),head=wp('Head'),lsh=wp('LeftArm'),rsh=wp('RightArm'),lul=wp('LeftUpLeg'),rul=wp('RightUpLeg'),lk=wp('LeftLeg'),rk=wp('RightLeg');
  const sc=hips.distanceTo(neck)/0.55;let hit=0;
  for(let k=1;k<=10;k++){const y=S.userData.baseY+(S.userData.tipY-S.userData.baseY)*k/10;const p=S.localToWorld(new V(0,y,0));
   const dd=Math.min(segD(p,hips,neck)-.14*sc,segD(p,lsh,rsh)-.07*sc,p.distanceTo(head)-.16*sc,segD(p,lul,lk)-.08*sc,segD(p,rul,rk)-.08*sc);if(dd<0){hit=1;worst=Math.min(worst,dd/sc)}}
  if(hit){pen++;frames.push(f)}}
 res[name]={pen,n,worst:+worst.toFixed(3),frames:frames.slice(0,20)}};
await run('idle',()=>{},20);
await run('atk1',()=>d.tryAttack(),24);await run('atk2',()=>d.tryAttack(),24);await run('atk3',()=>d.tryAttack(),24);await run('atk4',()=>d.tryAttack(),30);
await run('block',()=>d.cbPress('block'),30);d.cbPress('unblock');d.frame(10,1/30);await run('heavy',()=>{d.tryHeavy();},20);await run('heavyRel',()=>{d.releaseHeavy&&d.releaseHeavy()},30);await run('dodge',()=>d.tryDodge(),25);
console.log('scn SW '+JSON.stringify(res));})()
