import fs from 'node:fs';import path from 'node:path';
import * as THREE from '/home/claude/lab/node_modules/three/build/three.module.js';
import {FBXLoader} from './FBXLoaderDbg.js';
const dir=process.argv[2];const L=new FBXLoader();const out=[];
for(const f of fs.readdirSync(dir).filter(f=>f.endsWith('.fbx')).sort()){const b=fs.readFileSync(path.join(dir,f));
 try{const o=L.parse(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');const a=o.animations[0];
  let hips=null;o.traverse(x=>{if(/Hips$/.test(x.name)&&!hips)hips=x});const tr=a&&a.tracks.find(t=>/Hips\.position/.test(t.name));
  let mv='';if(tr){const v=tr.values,n=v.length/3;mv=[(v[(n-1)*3]-v[0]).toFixed(1),(v[(n-1)*3+2]-v[2]).toFixed(1)].join('/')}
  out.push(f+' | '+(a?a.duration.toFixed(2)+'s '+a.tracks.length+'tr':'no anim')+' | hipsΔxz '+mv)}catch(e){out.push(f+' ERR '+e.message)}}
console.log(out.join('\n'));
