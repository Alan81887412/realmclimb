// Node.js 24，在可解析 three@0.180.0 的環境執行 node map/dev/lab/bake_wolf.mjs。
// 從實際蒙皮烤製，再以序列化後的軌道驗收。只輸出灰狼兩段移動，不改共用 CANID。
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { AnimationMixer, AnimationClip, Box3, Vector3, Group } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import decoder from '../../cc/meshopt_decoder.js';
import { Rig, CANID, planBody, bakeClip, applyPose } from './gait.js';

const file = path => new URL(path, import.meta.url);
const read = path => JSON.parse(readFileSync(file(path),'utf8'));
const lengthM = 2.87, samples = 240;
const configs = [
  { name:'gallop', speed:6.6, period:.40, duty:.26, reference:2.26 },
  { name:'trot', speed:2.4, period:.46, duty:.42, reference:1.47 }
];

// 無需下載貼圖。把外部緩衝區包成資料網址，交給專案的 meshopt 解碼器。
const gltf = read('../../g/wolf.json');
delete gltf.images;
delete gltf.textures;
delete gltf.materials;
for (const m of gltf.meshes) for (const p of m.primitives) delete p.material;
for (const b of gltf.buffers) if (b.uri) {
  b.uri = 'data:application/octet-stream;base64,' + readFileSync(file('../../g/'+b.uri)).toString('base64');
}
// Node 沒有瀏覽器的載入進度事件，FileLoader 讀取資料網址時仍會建立它。
globalThis.ProgressEvent ??= class extends Event {
  constructor(type, fields) { super(type); Object.assign(this, fields); }
};
const { scene } = await new GLTFLoader().setMeshoptDecoder(decoder).parseAsync(gltf,'');
const mesh = scene.getObjectByProperty('isSkinnedMesh',true);
const rig = new Rig(scene);
rig.useTrunkPivot = true;
rig.measureHooves(mesh);
// 地圖 r128 的 prepModel 以綁定幾何外框定比例，保留模型空間求解。
const bbox = new Box3().setFromBufferAttribute(mesh.geometry.attributes.position).applyMatrix4(mesh.matrixWorld);
const size = bbox.getSize(new Vector3()), scale = lengthM / Math.max(size.x,size.z);
const feet = Object.entries(rig.legs);
const clips = {}, report = { scale, samples, clips:{} };
const fixed = v => Number(v.toFixed(7));
function stats(a) {
  a.sort((x,y)=>x-y);
  const n = a.length;
  if (!n || !a.every(Number.isFinite)) throw Error('量測樣本缺失或異常');
  return { median:fixed((a[(n-1)>>1]+a[n>>1])/2), p95:fixed(a[Math.ceil(.95*n)-1]) };
}

function bake({ name, speed, period, duty, reference }) {
  const rate = speed / (reference*lengthM/1.45);
  const g = structuredClone(CANID[name]);
  // 原本 18 度在抬踵時把右前掌蒙皮壓到地下約 5.5 公分。接觸末端與擺腿開頭須連續。
  Object.assign(g,{ T:period*rate, stride:speed*period/scale, duty, reach:.955, boA:10, swingPitch:10 });
  g.front.zStrike = g.stride*duty/2+.090;
  g.rear.zStrike = g.stride*duty/2+.045;
  const plan = planBody(rig,g,samples);
  let clamps = 0;
  for (let i=0; i<samples; i++) {
    const pose = applyPose(rig,g,plan,i/samples);
    for (const leg of Object.values(pose.legs)) if (leg.stance && leg.reach) clamps++;
  }
  // 百分之一週期的格線涵蓋所有落地和離地相位。
  const clip = bakeClip(rig,g,plan,100/g.T,'wolf');
  const json = AnimationClip.toJSON(clip);
  // 用內容產生固定識別碼，避免重烤同一份資料時產生無意義的差異。
  const hash = createHash('sha256').update(JSON.stringify(json.tracks)).digest('hex');
  json.uuid = [hash.slice(0,8),hash.slice(8,12),'5'+hash.slice(13,16),'a'+hash.slice(17,20),hash.slice(20,32)].join('-');
  clips[clip.name] = json;
  return { g, rate, clamps, speed, period, name:clip.name };
}
const jobs = configs.map(bake);
const output = JSON.stringify(clips);
const decoded = JSON.parse(output);

// 將外框底部對齊地面，依目前 snapPrep 的 12 格取樣，計算相對待機的下移量。
const world = new Group();
world.add(scene);
scene.position.y = -bbox.min.y;
world.scale.setScalar(scale);
const mixer = new AnimationMixer(scene), v = new Vector3();
function sample(t) {
  mixer.setTime(t);
  world.updateMatrixWorld(true);
}
function snapMin(clip) {
  const action = mixer.clipAction(clip).play();
  let min = Infinity;
  for (let i=0; i<12; i++) {
    sample(i*clip.duration/12);
    for (const [,leg] of feet) min = Math.min(min,rig.B[leg.names.at(-1)].getWorldPosition(v).y);
  }
  action.stop();
  return min;
}
const idle = snapMin(AnimationClip.parse(read('../../c/wolf.json').wolf_idle));
function verify({g, rate, clamps, speed, period, name}) {
  const clip = AnimationClip.parse(decoded[name]);
  const snap = Math.max(0,Math.min(.6,snapMin(clip)-idle));
  let seam = 0, min = Infinity;
  for (const t of clip.tracks) {
    if (!t.validate() || Math.abs(t.times.at(-1)-clip.duration)>1e-6) throw Error('軌道時間錯誤 '+t.name);
    const n = t.getValueSize();
    for (let j=0;j<n;j++) seam = Math.max(seam,Math.abs(t.values[j]-t.values[t.values.length-n+j]));
  }
  const action = mixer.clipAction(clip).play();
  const data = Object.fromEntries(feet.map(([key])=>[key,{
    z:[], slip:[], extension:0, cycleExtension:0, positions:[]
  }]));
  const dt = period/samples;
  for (let i=0;i<=samples;i++) {
    sample(i*clip.duration/samples);
    if (i<samples) for (let j=0;j<mesh.geometry.attributes.position.count;j++) {
      min = Math.min(min, mesh.getVertexPosition(j,v).applyMatrix4(mesh.matrixWorld).y);
    }
    for (const [key,L] of feet) {
      const f = data[key], phase = (i/samples-g.strike[key]+1)%1;
      const pos = L.names.map(n=>rig.B[n].getWorldPosition(new Vector3()));
      const toe = pos.at(-1), base = pos.at(-2);
      // 矢狀面內用膝到掌根的弦長保留當格飛節彎曲，前腿則是肘到腕。
      const yz = (a,b)=>Math.hypot(a.y-b.y,a.z-b.z);
      const extension = yz(pos[0],base)/(L.seg[0]*scale+yz(pos[1],base));
      f.cycleExtension = Math.max(f.cycleExtension,extension);
      f.positions.push(toe);
      if (phase >= g.duty) { f.prev = null; continue; }
      f.extension = Math.max(f.extension,extension);
      if (f.prev) {
        const sweep = (f.prev.z-toe.z)/dt;
        f.z.push(sweep);
        f.slip.push(Math.hypot(speed-sweep,(toe.x-f.prev.x)/dt)/speed);
      }
      f.prev = toe;
    }
  }
  action.stop();
  const legs = {};
  for (const [key,f] of Object.entries(data)) {
    // 額外列出物理測試的高度門檻結果。它會把部分剛離地、快落地的格子算入。
    const cutoff = Math.min(...f.positions.map(p=>p.y))+.035, nearGround = [];
    for (let i=1;i<f.positions.length;i++) {
      const a=f.positions[i-1], b=f.positions[i];
      if (a.y<cutoff && b.y<cutoff) nearGround.push(Math.hypot((b.x-a.x)/dt,speed+(b.z-a.z)/dt)/speed);
    }
    legs[key] = { samples:f.z.length, sweepMps:stats(f.z), slipRatio:stats(f.slip),
      maxStanceExtension:fixed(f.extension), maxCycleExtension:fixed(f.cycleExtension),
      nearGroundSlipRatio:stats(nearGround) };
  }
  const pass = seam===0 && clamps===0 && min-snap>=-.05 && Object.values(legs).every(l=>
    Math.abs(l.sweepMps.median/speed-1)<.02 && l.slipRatio.p95<.05 && l.maxStanceExtension<=.96 && l.nearGroundSlipRatio.median<=.35);
  return { speed, period, duration:g.T, rate, duty:g.duty, strideM:fixed(g.stride*scale),
    legs, clamps, skinMinM:fixed(min), snapM:fixed(snap), skinAfterSnapM:fixed(min-snap), seamMaxAbs:seam, pass };
}
for (const job of jobs) report.clips[job.name] = verify(job);
const metrics = JSON.stringify(report,null,2)+'\n';
console.log(metrics);
if (!Object.values(report.clips).every(r=>r.pass)) throw Error('驗收未通過，未更新片段');
mkdirSync(file('../out/'),{recursive:true});
writeFileSync(file('../out/wolf_locomotion_v2.json'),output+'\n');
writeFileSync(file('wolf_locomotion_v2.metrics.json'),metrics);
