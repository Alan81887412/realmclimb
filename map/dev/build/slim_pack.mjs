// 地圖模型無損壓縮：把 glTF JSON 裡頂點、索引的 bufferView 用 meshopt 編碼（EXT_meshopt_compression），解回來逐位元組相同
// 用法：node pack.mjs 輸入.json 輸出.json
import fs from 'node:fs';
import { MeshoptEncoder as E } from './node_modules/meshoptimizer/meshopt_encoder.js';
import { MeshoptDecoder as D } from './node_modules/meshoptimizer/meshopt_decoder.mjs';
await E.ready; await D.ready;
const [inp, out] = process.argv.slice(2);
const j = JSON.parse(fs.readFileSync(inp, 'utf8'));
if (!j.buffers || j.buffers.length !== 1 || !j.buffers[0].uri || !j.buffers[0].uri.startsWith('data:') || (j.extensionsUsed || []).includes('EXT_meshopt_compression')) { console.log('SKIP', inp); process.exit(0); }
const src = Buffer.from(j.buffers[0].uri.split(',')[1], 'base64');
const CS = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }, NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
// 每個 bufferView 的元素大小（從用到它的 accessor 推）
const elem = {};
for (const a of j.accessors || []) if (a.bufferView != null) { const s = CS[a.componentType] * NC[a.type]; (elem[a.bufferView] ||= new Set()).add(s); }
const comp = [], keep = [];
let saved = 0;
const parts0 = [], parts1 = []; let off0 = 0, off1 = 0;
const pad = (arr, n) => { while (n % 4) { arr.push(Buffer.alloc(1)); n++; } return n; };
j.bufferViews.forEach((bv, i) => {
  const data = src.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
  let mode = null, size = 0;
  if (bv.target === 34963) { const s = [...(elem[i] || [])]; if (s.length === 1 && (s[0] === 2 || s[0] === 4) && (bv.byteLength / s[0]) % 3 === 0) { mode = 'TRIANGLES'; size = s[0]; } }
  else if (bv.target === 34962) { size = bv.byteStride || ([...(elem[i] || [])].length === 1 ? [...elem[i]][0] : 0); if (size && size % 4 === 0 && size <= 256 && bv.byteLength % size === 0) mode = 'ATTRIBUTES'; }
  if (mode) {
    const count = bv.byteLength / size;
    const enc = E.encodeGltfBuffer(new Uint8Array(data), count, size, mode, 0);
    const chk = new Uint8Array(count * size); D.decodeGltfBuffer(chk, count, size, enc, mode);
    if (!Buffer.from(chk).equals(data)) {
      // 索引編碼可能把三角形的三個頂點轉個起點（繞向不變、同一個三角形）：逐個三角形比對，轉過也算相同
      if (mode !== 'TRIANGLES') throw new Error('mismatch ' + inp + ' view ' + i);
      const A = size === 2 ? new Uint16Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.length)) : new Uint32Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.length));
      const B = size === 2 ? new Uint16Array(chk.buffer) : new Uint32Array(chk.buffer);
      for (let t = 0; t < A.length; t += 3) { const a = [A[t], A[t+1], A[t+2]], b = [B[t], B[t+1], B[t+2]];
        const same = [0, 1, 2].some(r => a[0] === b[r] && a[1] === b[(r + 1) % 3] && a[2] === b[(r + 2) % 3]);
        if (!same) throw new Error('tri mismatch ' + inp + ' view ' + i + ' t ' + t); }
    }
    if (enc.length < data.length * 0.95) {
      const o0 = off0; parts0.push(Buffer.from(enc)); off0 = pad(parts0, off0 + enc.length);
      const o1 = off1; off1 = off1 + bv.byteLength; while (off1 % 4) off1++;
      const nb = { buffer: 1, byteOffset: o1, byteLength: bv.byteLength, extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: o0, byteLength: enc.length, byteStride: size, count, mode } } };
      if (bv.byteStride) nb.byteStride = bv.byteStride; if (bv.target) nb.target = bv.target;
      j.bufferViews[i] = nb; saved += bv.byteLength - enc.length; return;
    }
  }
  const o0 = off0; parts0.push(Buffer.from(data)); off0 = pad(parts0, off0 + data.length);
  const nb = Object.assign({}, bv, { buffer: 0, byteOffset: o0 }); j.bufferViews[i] = nb;
});
if (!saved) { console.log('NOGAIN', inp); process.exit(0); }
const b0 = Buffer.concat(parts0);
j.buffers = [{ byteLength: b0.length, uri: 'data:application/octet-stream;base64,' + b0.toString('base64') }, { byteLength: off1, extensions: { EXT_meshopt_compression: { fallback: true } } }];
j.extensionsUsed = [...new Set([...(j.extensionsUsed || []), 'EXT_meshopt_compression'])];
j.extensionsRequired = [...new Set([...(j.extensionsRequired || []), 'EXT_meshopt_compression'])];
const s = JSON.stringify(j); fs.writeFileSync(out + '.tmp', s); fs.renameSync(out + '.tmp', out);
console.log('OK', inp, fs.statSync(inp).size, '->', s.length);
