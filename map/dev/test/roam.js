(async()=>{const d=__dbg;for(let i=0;i<300&&d.MOBS.length<20;i++)await new Promise(o=>setTimeout(o,1000));d.manual(true);
const free=m=>{const o=m.o;m.o=false;const r=!d.blocked(m.X,m.Y,d.walkTop(m.X,m.Y,d.gridH(m.X,m.Y)+.4));m.o=o;return r};
let bad=0,tot=0;const bx={};for(let f=0;f<200;f++){if(f%50===0){const m=d.MOBS[(f/50|0)*7%d.MOBS.length];d.teleport(m.X,m.Y)}d.frame(1,1/30);
 for(const m of d.MOBS){if(!m.g||!m.g.visible)continue;tot++;if(!free(m)){bad++;bx[m.sp]=(bx[m.sp]||0)+1}}}
console.log('scn ROAM mobs',d.MOBS.length,'bad',bad,'of',tot,JSON.stringify(bx))})()
