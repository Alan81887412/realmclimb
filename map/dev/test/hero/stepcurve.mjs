// 在專案根目錄安裝 npm install --no-save --no-package-lock three@0.128.0
// 執行 node map/dev/test/hero/stepcurve.mjs，輸出 map/dev/out/hero_step_curves.json
// 沿用 T3 footslide.mjs 的骨架取樣、攻擊時間與 60 Hz 推進模型。
// T3 是直接執行的報表，這裡保留相同算法，避免載入時執行另一份報表。
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as THREE from 'three';

const map = new URL('../../../', import.meta.url);
const read = path => readFileSync(new URL(path, map), 'utf8');
const { nodes } = JSON.parse(read('cc/base_m.json'));
const clips = JSON.parse(read('c/hero_meshy.json'));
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

// 與 T3 一樣，每腳以整段最低高度加 2 cm 判定接觸。
// 高度無法直接量出承重，保守地只放行無接觸或兩腳都往後的區間。
function intervals(move) {
  const clip = clips[move.clip], pose = sampler(clip);
  const full = sample(clip.duration, pose);
  const floor = [0, 1].map(j => Math.min(...full.map(f => f.feet[j].y)) + .02);
  const frames = sample(move.dur, t => pose(move.clipTime(t)));
  return frames.slice(1).map((b, i) => {
    const a = frames[i];
    const dz = a.feet.map((p, j) => p.z - b.feet[j].z);
    const contact = dz.filter((_, j) => Math.max(a.feet[j].y, b.feet[j].y) <= floor[j]);
    const air = !contact.length;
    return { t0: a.t, t1: b.t, contact, air, allow: air || dz.every(d => d > 0) };
  });
}

// 約每 1/60 秒一個節點，保留所有允許區間的邊界，避免線性內插跨過禁推區。
// 突進必須在命中前結束，僅使用完整落在命中前的區間。
function blocks(rows, end) {
  const groups = [];
  for (const { t0, t1, contact, air, allow } of rows) {
    const active = allow && t1 <= end;
    let g = groups.at(-1);
    if (!g || g.active !== active || g.air !== air || (active && t1 - g.t0 > 1 / 60)) {
      g = { t0, active, air, back: 0 };
      groups.push(g);
    }
    g.t1 = t1;
    g.dt = t1 - g.t0;
    for (const d of contact) g.back += d / contact.length;
  }
  return groups;
}

// 踩地時優先匹配支撐腳的平均後移量。距離不足就等比縮小，
// 多出的距離優先放在騰空期，否則按可用時間均攤。
function curve(rows, duration, distance, lunge) {
  const groups = blocks(rows, duration);
  const allowed = groups.filter(g => g.active);
  const time = allowed.reduce((s, g) => s + g.dt, 0);
  assert(time > 0 && distance > 0, '沒有可用推進時段或距離');
  const back = allowed.reduce((s, g) => s + g.back, 0);
  const air = allowed.reduce((s, g) => s + (g.air ? g.dt : 0), 0);
  let elapsed = 0, ratio = 0, peak = 0;
  const points = [[0, 0]];
  for (const g of groups) {
    if (g.active) {
      elapsed += g.dt;
      if (lunge) {
        // 僅供比較：將原本的突進緩出映射到可推進時間，並保留命中期限。
        ratio = 1 - (1 - elapsed / time) ** 2;
      } else {
        const extra = Math.max(0, distance - back);
        const share = air ? (g.air ? g.dt / air : 0) : g.dt / time;
        ratio += g.back / Math.max(distance, back) + extra * share / distance;
      }
      if (g === allowed.at(-1)) ratio = 1;
    }
    const value = +ratio.toFixed(8);
    peak = Math.max(peak, distance * (value - points.at(-1)[1]) / g.dt);
    points.push([g.t1, value]);
  }
  return { points, availableMs: +(time * 1000).toFixed(1), peakMps: +peak.toFixed(2) };
}

// 每點為 [出招後秒數, 累積比例]。直接驗證輸出節點的線性內插。
function interpolate(points, t) {
  for (let i = 1; i < points.length; i++) {
    const [end, b] = points[i], [start, a] = points[i - 1];
    if (t <= end) return a + (b - a) * ((t - start) / (end - start));
  }
  return 1;
}

function measure(rows, forward) {
  let net = 0, slide = 0;
  for (const { t0, t1, contact } of rows) {
    const dx = forward(t1) - forward(t0);
    for (const dz of contact) {
      net += (dx - dz) / contact.length;
      slide += Math.abs(dx - dz) / contact.length;
    }
  }
  return { netCm: +(net * 100).toFixed(2), slideCm: +(slide * 100).toFixed(2) };
}

// 嚴格限制下的累積滑動下界（不限制峰速）。禁推格的滑動無法消除。
// 允許格若兩腳後移量不同，推進介於兩者之間時平均絕對誤差最小。
// 全程距離低於這些下限的總和就會後滑，超過上限且無騰空期就會前滑。
function lowerBoundCm(rows, distance) {
  let fixed = 0, low = 0, high = 0;
  for (const { allow, contact } of rows) {
    if (!allow) {
      for (const dz of contact) fixed += Math.abs(dz) / contact.length;
    } else if (!contact.length) {
      high = Infinity;
    } else {
      const min = Math.min(...contact), max = Math.max(...contact);
      fixed += (max - min) / 2;
      low += min;
      high += max;
    }
  }
  return +((fixed + Math.max(0, low - distance, distance - high)) * 100).toFixed(2);
}

// step 只取代原有初速衰減。實際突進距離仍由遊戲按目標決定。
// gatedLungeTrial 僅供驗證嚴格時段限制的代價，不能與原突進疊加。
const output = {};
console.log('片段  總距離(m)  淨滑前→後(cm)  累積前→後(cm)  嚴格下界(cm)  限制突進試算(淨滑 cm / 累積 cm / 峰速 m/s)');
for (const [name, move] of attacks()) {
  const { dur, hit, lunge = 0 } = move;
  const rows = intervals(move);
  const original = displacement(move);
  const stepM = displacement({ ...move, lunge: 0 })(dur);
  const total = stepM + lunge;
  // 目前兩個突進招式的 step 都為零。保留遊戲依目標調整距離與自動貼近的規則。
  const step = stepM ? curve(rows, dur, stepM, false) : null;
  const trial = lunge ? curve(rows, hit, lunge, true) : null;
  const lungeOnly = displacement({ ...move, step: 0 });
  const aligned = t => stepM * (step ? interpolate(step.points, t) : 0);
  const after = t => aligned(t) + lungeOnly(t);
  const gated = t => aligned(t) + (trial ? lunge * interpolate(trial.points, t) : 0);
  for (const c of [step, trial].filter(Boolean)) {
    assert.deepEqual(c.points[0], [0, 0]);
    assert.equal(c.points.at(-1)[1], 1);
    assert(Math.abs(c.points.at(-1)[0] - dur) < 1e-10);
    for (let i = 1; i < c.points.length; i++) {
      const [t, value] = c.points[i], [prev, last] = c.points[i - 1];
      assert(t > prev && value >= last && value <= 1, name);
    }
  }
  for (const { t0, t1, allow } of rows) {
    const dx = gated(t1) - gated(t0);
    assert(dx >= -1e-10 && (allow || Math.abs(dx) < 1e-10), name);
  }
  for (const f of [original, after, gated]) {
    assert(f(0) === 0 && Math.abs(f(dur) - total) < 1e-10, name);
  }
  if (trial) assert.equal(interpolate(trial.points, hit), 1);
  const before = measure(rows, original), current = measure(rows, after);
  const test = trial ? measure(rows, gated) : null;
  const minSlideCm = lowerBoundCm(rows, total);
  assert((test ?? current).slideCm >= minSlideCm, name);
  output[name] = {
    dur, hit, stepM, lungeM: lunge, step, before, after: current, minSlideCm,
    ...(trial && { gatedLungeTrial: { ...trial, after: test } })
  };
  console.log(name, total.toFixed(3), before.netCm, '→', current.netCm,
    before.slideCm, '→', current.slideCm, minSlideCm, test ? [test.netCm, test.slideCm, trial.peakMps].join(' / ') : current.slideCm > before.slideCm ? '累積增加' : '');
}
const dir = new URL('dev/out/', map);
mkdirSync(dir, { recursive: true });
// 每個時間點獨立一行，方便檢視版本差異。
const json = JSON.stringify(output, null, 2).replace(/\[\s+([\d.e+-]+),\s+([\d.e+-]+)\s+\]/g, '[$1, $2]');
assert.deepEqual(JSON.parse(json), output);
writeFileSync(new URL('hero_step_curves.json', dir), json + '\n');
