import { readFileSync } from 'node:fs';

const hips = 'mixamorigHips.position';
const uuids = new Map();
let failures = 0;

function checkClip(key, clip, bones) {
  const errors = [];
  const { uuid, duration, tracks } = clip ?? {};
  if (typeof uuid !== 'string' || !uuid.trim()) errors.push('缺少有效的 uuid');
  else if (uuids.has(uuid)) errors.push(`uuid ${uuid} 與 ${uuids.get(uuid)} 重複`);
  else uuids.set(uuid, key);
  if (!Number.isFinite(duration) || duration < 0) errors.push('duration 無效');
  if (!Array.isArray(tracks)) errors.push('缺少 tracks 陣列');

  let frames = 0;
  let heightMin = Infinity;
  let heightMax = -Infinity;
  let sway = 0;
  const names = new Set();
  for (const track of Array.isArray(tracks) ? tracks : []) {
    const { name, times, values } = track ?? {};
    const position = name === hips;
    if (typeof name !== 'string' || (!position && !name.endsWith('.quaternion'))) {
      errors.push(`不允許的軌道：${name}`);
      continue;
    }
    const bone = name.slice(0, name.lastIndexOf('.'));
    if (!bones.has(bone)) errors.push(`${name}：骨架找不到 ${bone}`);
    if (names.has(name)) errors.push(`${name}：軌道重複`);
    names.add(name);

    if (!Array.isArray(times) || !times.length || !times.every(Number.isFinite)) {
      errors.push(`${name}：times 須為非空數值陣列`);
      continue;
    }
    frames = Math.max(frames, times.length);
    for (let i = 1; i < times.length; i++) {
      if (times[i] <= times[i - 1]) errors.push(`${name} 第 ${i + 1} 格時間未遞增`);
    }
    // seg.py 將靜止軌道壓成時間為 0 的單格。
    const end = times.length === 1 ? 0 : duration;
    if (Math.abs(times.at(-1) - end) > 1e-3 + Number.EPSILON) {
      errors.push(`${name}：末格時間 ${times.at(-1)}，預期 ${end}`);
    }

    const stride = position ? 3 : 4;
    const count = times.length * stride;
    if (!Array.isArray(values) || values.length !== count || !values.every(Number.isFinite)) {
      errors.push(`${name}：values 應含 ${count} 個有限數值`);
      continue;
    }
    for (let i = 0; i < times.length; i++) {
      const j = i * stride;
      const x = values[j], y = values[j + 1], z = values[j + 2];
      if (position) {
        if ((i === 0 || i === times.length - 1) && (Math.abs(x) > 1e-4 || Math.abs(z) > 1e-4)) {
          errors.push(`${name} 第 ${i + 1} 格未歸零（x=${x}, z=${z}）`);
        }
        heightMin = Math.min(heightMin, y);
        heightMax = Math.max(heightMax, y);
        sway = Math.max(sway, Math.hypot(x, z));
      } else {
        const w = values[j + 3];
        const norm = Math.hypot(x, y, z, w);
        if (Math.abs(norm - 1) > 1e-3 + Number.EPSILON) {
          errors.push(`${name} 第 ${i + 1} 格四元數長度 ${norm}`);
        }
        if (i > 0) {
          const dot = x * values[j - 4] + y * values[j - 3] + z * values[j - 2] + w * values[j - 1];
          if (dot < 0) errors.push(`${name} 第 ${i}、${i + 1} 格內積 ${dot}`);
        }
      }
    }
  }
  if (!names.has(hips)) errors.push(`缺少 ${hips}`);
  const metres = v => (v * 1.7).toFixed(4);
  const stats = heightMin === Infinity ? '髖部資料無效'
    : `髖高 ${metres(heightMin)}～${metres(heightMax)} m，最大水平晃動 ${metres(sway)} m`;
  console.log(`${errors.length ? '不合格' : '合格'} ${key}  ${duration} s  ${frames} 格  ${stats}`);
  for (const error of errors) console.error(`  ${key}：${error}`);
  if (errors.length) failures++;
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

try {
  const base = readJson(new URL('../../../cc/base_m.json', import.meta.url));
  // three.js 載入 glTF 時會移除骨名中的冒號，例如 mixamorig:Hips。
  const bones = new Set(base.skins.flatMap(skin =>
    skin.joints.map(index => base.nodes[index].name.replaceAll(':', ''))));
  const clips = readJson(process.argv[2] ?? new URL('../../../c/hero_meshy.json', import.meta.url));
  if (!clips || typeof clips !== 'object' || Array.isArray(clips) || !Object.keys(clips).length) {
    throw new Error('片段檔應為以片段名稱為鍵的非空物件');
  }
  for (const [key, clip] of Object.entries(clips)) checkClip(key, clip, bones);
  console.log(`共 ${Object.keys(clips).length} 段，${failures} 段不合格`);
  if (failures) process.exitCode = 1;
} catch (error) {
  console.error('檢查失敗：', error.message);
  process.exitCode = 1;
}
