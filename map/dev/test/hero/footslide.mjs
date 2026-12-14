// 在專案根目錄安裝 npm install --no-save --no-package-lock three@0.128.0
// 執行 node map/dev/test/hero/footslide.mjs [補充走跑片段的 JSON 路徑]
// main 尚無走跑時，可先 git fetch origin pull/18/head:refs/remotes/origin/hero-meshy-loco
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { runInNewContext } from 'node:vm';
import * as THREE from 'three';

const map = new URL('../../../', import.meta.url);
const read = path => readFileSync(new URL(path, map), 'utf8');
const { nodes } = JSON.parse(read('cc/base_m.json'));
const clips = JSON.parse(read('c/hero_meshy.json'));
const reference = { MH_RUN: 4.2, MH_WALK: 1.24 };
const missing = Object.keys(reference).filter(name => !clips[name]);
if (missing.length) {
  const source = process.argv[2] || 'origin/hero-meshy-loco';
  let extra;
  try {
    extra = JSON.parse(process.argv[2] ? readFileSync(source, 'utf8') :
      execFileSync('git', ['show', source + ':map/c/hero_meshy.json'],
        { cwd: map, maxBuffer: 32 * 1024 * 1024 }));
  } catch (err) {
    throw new Error('無法補讀走跑片段，請提供 JSON 路徑或先抓取 PR #18（見檔首）', { cause: err });
  }
  for (const name of missing) {
    if (!extra[name]) throw new Error(source + ' 缺少 ' + name);
    clips[name] = extra[name];
  }
  console.log('從', source, '補讀', missing.join('、'));
}

// 只建腳趾到根節點的祖先鏈，每段重新套用靜止姿勢。
function sampler(clip) {
  const parent = new Map();
  nodes.forEach((node, i) => node.children?.forEach(child => parent.set(child, i)));
  const root = new THREE.Group();
  const bones = new Map();
  function build(i) {
    if (i === undefined) return root;
    if (i < 0) throw new Error('骨架缺少腳趾節點');
    const node = nodes[i];
    const name = node.name.replaceAll(':', '');
    if (bones.has(name)) return bones.get(name);
    const bone = new THREE.Bone();
    if (node.translation) bone.position.fromArray(node.translation);
    if (node.rotation) bone.quaternion.fromArray(node.rotation);
    if (node.scale) bone.scale.fromArray(node.scale);
    build(parent.get(i)).add(bone);
    bones.set(name, bone);
    return bone;
  }
  const toes = ['Left', 'Right'].map(side =>
    build(nodes.findIndex(n => n.name === 'mixamorig:' + side + 'ToeBase')));
  const updates = [];
  for (const track of THREE.AnimationClip.parse(clip).tracks) {
    const [name, prop] = track.name.split('.');
    const bone = bones.get(name);
    if (!bone) continue;
    const curve = track.createInterpolant();
    if (prop === 'quaternion') {
      updates.push(t => bone.quaternion.fromArray(curve.evaluate(t)).normalize());
    } else if (track.name === 'mixamorigHips.position') {
      updates.push(t => bone.position.fromArray(curve.evaluate(t)).multiplyScalar(1.7));
    }
  }
  return t => {
    for (const update of updates) update(t);
    root.updateMatrixWorld(true);
    return toes.map(toe => new THREE.Vector3().setFromMatrixPosition(toe.matrixWorld));
  };
}

// 每秒至少取 960 個區間，包含首尾。模型前方為 +Z，後移記正值。
function sample(duration, pose) {
  const count = Math.ceil(duration * 960);
  return Array.from({ length: count + 1 }, (_, i) => {
    const t = duration * i / count;
    return { t, feet: pose(t) };
  });
}

function measure(frames, forward = () => 0, fullFeet) {
  const feet = [0, 1].map(j => ({
    min: fullFeet?.[j].min ?? Math.min(...frames.map(f => f.feet[j].y)), time: 0, back: 0
  }));
  let push = 0, back = 0, slide = 0, time = 0;
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1], b = frames[i], dt = b.t - a.t;
    const dx = forward(b.t) - forward(a.t);
    const contact = [];
    feet.forEach((foot, j) => {
      const p = a.feet[j], q = b.feet[j];
      if (Math.max(p.y, q.y) > foot.min + 0.02) return;
      foot.time += dt;
      foot.back += p.z - q.z;
      contact.push(p.z - q.z);
    });
    // 雙腳同時著地時取兩腳平均，避免重複計算身體推進；騰空不計。
    for (const dz of contact) {
      push += dx / contact.length;
      back += dz / contact.length;
      slide += Math.abs(dx - dz) / contact.length;
    }
    if (contact.length) time += dt;
  }
  return { feet, push, back, slide, time };
}

// 以專案內的招式定義和 mhApply 取得三組連擊與覆寫後的命中時間，
// 沿用 atkClipT 的命中前後分段映射，不執行瀏覽器初始化或戰鬥迴圈。
function attacks() {
  const js = read('dev/combat/combat.js');
  function section(start, end) {
    const i = js.indexOf(start), j = js.indexOf(end, i);
    if (i < 0 || j < 0) throw new Error('無法從 combat.js 讀取 ' + start);
    return js.slice(i, j);
  }
  const code = [
    section('const at=', 'const COMBO_WIN='),
    section('function atkClipT(', 'function showMove('),
    'const HCLIP = {}; mhApply(); ({ M1H, HCLIP, atkClipT })'
  ].join('\n');
  const heroActs = Object.fromEntries(Object.entries(clips).map(([name, clip]) =>
    [name, { getClip: () => clip }]));
  const moves = new Map();
  for (const hc of ['A', 'B', 'C']) {
    const { M1H, HCLIP, atkClipT } = runInNewContext(code, {
      location: { search: '?hc=' + hc }, heroActs
    });
    for (const a of [...M1H.light, M1H.heavy, M1H.a2, M1H.b, M1H.sprint, M1H.dodge, M1H.back]) {
      // 滿蓄力放開時，從片段命中時間的一半接著播。
      const c0 = a === M1H.heavy ? HCLIP[a.clip] * .5 : 0;
      moves.set(a.clip, { ...a, clipTime: t => atkClipT(a, t, a.dur, a.hit, c0) });
    }
  }
  return moves;
}

// 模擬直線、無目標、無碰撞、無初始動量。依遊戲每幀先移動再衰減，
// 用 60 Hz 並在幀內線性插值，額外突進在命中時完成。
function displacement({ step, hit, lunge = 0 }) {
  const positions = [0];
  for (let v = step; v > .02; v *= Math.exp(-9 / 60)) {
    positions.push(positions.at(-1) + v / 60);
  }
  return t => {
    const f = Math.min(t * 60, positions.length - 1), i = Math.floor(f);
    const distance = positions[i] + (positions[Math.ceil(f)] - positions[i]) * (f - i);
    return distance + lunge * (1 - Math.max(0, 1 - t / hit) ** 2);
  };
}

const fmt = n => Number.isFinite(n) ? n.toFixed(3).replace(/^-0\.000$/, '0.000') : '無踩地';
const cm = n => (100 * n).toFixed(1);
const footStats = f => [fmt(f.min), fmt(f.back / f.time)];
console.log('各腳距該段自身最低點 2 cm 內視為踩地，後移為正、前移為負。');
console.log('片段          左最低(m) 左後移(m/s) 右最低(m) 右後移(m/s)');
const results = new Map();
for (const [name, clip] of Object.entries(clips)) {
  const result = measure(sample(clip.duration, sampler(clip)));
  results.set(name, result);
  console.log(name.padEnd(13), result.feet.flatMap(footStats).map(v => v.padStart(9)).join('  '));
}

console.log('\n1 倍速無滑速度（雙腳依踩地時間加權，m/s）');
for (const [name, ref] of Object.entries(reference)) {
  const [l, r] = results.get(name).feet;
  const speed = (l.back + r.back) / (l.time + r.time);
  console.log(name, fmt(speed), 'PR #18', ref, '差值', fmt(speed - ref));
}

console.log('\n攻擊估算（60 Hz、無目標、重劈滿蓄力，距離為 cm）');
console.log('淨滑＝踩地推進－腳後移，正為前滑。累積滑動逐區間取絕對值。');
console.log('片段         初速(m/s) 時長(s) 命中(s) 全程推進 踩地推進 腳後移   淨滑   累積滑動');
for (const [name, move] of attacks()) {
  const pose = sampler(clips[name]);
  const forward = displacement(move);
  const frames = sample(move.dur, t => pose(move.clipTime(t)));
  const { push, back, slide, time } = measure(frames, forward, results.get(name).feet);
  const distances = time ? [push, back, push - back, slide].map(cm) : ['無踩地'];
  console.log(name.padEnd(12), [move.step, move.dur, move.hit, cm(forward(move.dur)), ...distances]
    .map(v => String(v).padStart(7)).join(' '));
}
