import fs from 'node:fs';import * as THREE from '/home/claude/lab/node_modules/three/build/three.module.js';import {FBXLoader} from './FBXLoaderDbg.js';
const b=fs.readFileSync('/home/claude/work/mixamo_src/X Bot.fbx');const o=new FBXLoader().parse(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');o.updateMatrixWorld(true);
const out={};const q=new THREE.Quaternion(),p=new THREE.Vector3(),s=new THREE.Vector3();
o.traverse(x=>{if(x.isBone){x.matrixWorld.decompose(p,q,s);out[x.name]={q:q.toArray(),p:p.toArray(),par:x.parent&&x.parent.name}}});
fs.writeFileSync('xbot_rest.json',JSON.stringify(out));for(const k of['mixamorigHips','mixamorigHead','mixamorigRightHand','mixamorigLeftFoot'])console.log(k,out[k].p.map(v=>v.toFixed(2)).join(','),out[k].par);
console.log('root',o.name,o.scale.toArray(),o.rotation.toArray().slice(0,3));
