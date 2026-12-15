/* 代理B 12-10：高級髮型 F1（h201）— 骨頭擺動（GPU 蒙皮）＋碰撞＋臉型跟隨。給捏臉頁副本用，主線合併時整段搬過去即可。
   檔案：f1/h201_l0.json（105 萬面，捏臉頁近看）、_l2.json（4 萬面）＝glTF JSON 內嵌 meshopt 壓縮（公開版不收 .glb）；開發用 .glb（含 _l1 15 萬面）在 hairP/F2/out；圖 f1/h201_n*.jpg（法線）、h201_d*.jpg（紅＝明暗、綠＝縫隙陰影）
   頂點屬性（離線算好，換髮型不用 CPU 逐點算）：
     _hairt → hairT（髮絲方向，取代 hairStrand）、_aux.x＝深度（取代 hairDepth）、_aux.y＝臉型跟隨權重、_aux.z＝開口/補面點（穿模檢查排除）
     _bonei/_bonew：0 頭、1 Spine2、2 Spine1、3.. 擺動鏈骨
   蒙皮：每根骨給一個「綁定模型座標 → 頭髮本地座標」矩陣 uL[i]；剛性骨＝身體同一套蒙皮公式（跟著身體走：背上那片貼著背、不會因頭大小拉桿被拉開）
   擺動鏈：5 條背後下段（掛 Spine1）＋ 2 條臉旁細髮（掛頭），每條 3 根骨；粒子模擬（重力、慣性、回到造型的彈簧、長度約束、碰撞）
   碰撞：鏈粒子對身體膠囊（手臂、大腿、臀背、上身、頭、地板）保持綁定姿勢時的間距；每個頂點另外對手臂、大腿 8 根膠囊推出（著色器） */
(function () {
  const F1 = window.F1 = { ID: 201 };
  const NCAP = 11;
  /* 代理C 12-11：膠囊推擠改成「保序軟推擠」。舊版把半徑內的點全部投影到半徑上 → 上下兩層被壓成同一層，甚至內層被推到外層外面（肩後髮片互穿的主因）。
     新版：離軸距離 L 在 [r−內帶, r+外帶] 之間單調映射到 [r, r+外帶]（C1 連續、先後次序不變）；r+外帶以外完全不動；推完一定 ≥ r（離皮只會更遠）。 */
  const CAPB = (() => { const q = typeof location !== 'undefined' ? location.search : ''; if (/[?&]capb=0\b/.test(q)) return [1e-6, 1e-6]; const m = q.match(/[?&]capb=([\d.]+),([\d.]+)/); return m ? [+m[1], +m[2]] : [.010, .006] })();  // [內帶, 外帶]（公尺）；?capb=0 回到舊的硬投影
  F1.isF1 = id => id === F1.ID;
  /* 12-11 代理C：模型改用 meshopt 壓縮（EXT_meshopt_compression＋KHR_mesh_quantization），載入前要設解碼器（f1/meshopt_decoder.js） */
  F1.load = (loader, url) => { if (window.MeshoptDecoder && loader.setMeshoptDecoder && !loader.__f1mo) { loader.setMeshoptDecoder(window.MeshoptDecoder); loader.__f1mo = 1 }
    return new Promise((ok, no) => loader.load(url, ok, undefined, no)) };
  /* 量化屬性轉回 float32：位置（int16＋node 平移縮放）、法線（int8 正規化）、UV（uint16 正規化）→ 後面的臉型跟隨、CPU 蒙皮照舊用浮點 */
  F1.mesh = g => { let m; g.scene.traverse(o => { if (o.isMesh) m = o }); if (!m) return m; const geo = m.geometry, A = geo.attributes;
    const deq = (at, k) => { const ar = at.isInterleavedBufferAttribute ? at.data.array : at.array; if (ar instanceof Float32Array) return null; const n = at.count, out = new Float32Array(n * k), get = [at.getX, at.getY, at.getZ].slice(0, k);
      const f = !at.normalized ? 1 : ar instanceof Int8Array ? 1 / 127 : ar instanceof Uint8Array ? 1 / 255 : ar instanceof Int16Array ? 1 / 32767 : ar instanceof Uint16Array ? 1 / 65535 : 1;
      for (let i = 0; i < n; i++) for (let c = 0; c < k; c++) { let v = get[c].call(at, i) * f; if (at.normalized && f !== 1) v = Math.max(-1, v); out[i * k + c] = v } return out };
    const p = deq(A.position, 3);
    if (p) { g.scene.updateMatrixWorld(true); const e = m.matrixWorld.elements; for (let i = 0; i < p.length; i += 3) { const x = p[i], y = p[i + 1], z = p[i + 2]; p[i] = e[0] * x + e[4] * y + e[8] * z + e[12]; p[i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; p[i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14] }
      geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); m.position.set(0, 0, 0); m.scale.set(1, 1, 1); m.quaternion.identity(); m.updateMatrix() }
    const nn = deq(A.normal, 3); if (nn) { for (let i = 0; i < nn.length; i += 3) { const l = Math.hypot(nn[i], nn[i + 1], nn[i + 2]) || 1; nn[i] /= l; nn[i + 1] /= l; nn[i + 2] /= l } geo.setAttribute('normal', new THREE.BufferAttribute(nn, 3)) }
    const uv = deq(A.uv, 2); if (uv) geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.computeBoundingSphere(); return m };
  /* 幾何準備：屬性改名、深度、臉型權重、原始位置 */
  F1.prepGeo = function (geo) {
    const a = geo.attributes;
    if (a._hairt && !a.hairT) geo.setAttribute('hairT', a._hairt);
    if (a._aux && !geo.userData.dep) {
      const n = a._aux.count, ar = a._aux.array, dep = new Float32Array(n), fw = new Float32Array(n), ex = new Uint8Array(n);
      for (let i = 0; i < n; i++) { dep[i] = ar[i * 4] / 255; fw[i] = ar[i * 4 + 1] / 255; ex[i] = ar[i * 4 + 2] > 127 ? 1 : 0 }
      geo.userData.dep = dep; geo.userData.faceW = fw; geo.userData.excl = ex;
    }
    if (!geo.userData.base) geo.userData.base = a.position.array.slice();
  };
  /* 臉型跟隨：跟底模 deform() 同一條公式，只動 faceW>0 的頭髮點（臉頰、耳旁、後頸那一圈） */
  F1.faceFollow = function (C, geo, face, SS) {
    if (geo.userData.faceKey === face) return; geo.userData.faceKey = face;
    const P = geo.attributes.position, b = geo.userData.base, fw = geo.userData.faceW, H = C.H, r = H.r, ye = H.chin + r * .85, n = P.count, A = P.array;
    for (let i = 0; i < n; i++) {
      let x = b[i * 3], y = b[i * 3 + 1]; const w = fw[i];
      if (w > 0 && face) { const t = SS(ye, H.chin, y), ax = Math.abs(x - H.cx) / r; let f = 1, dy = 0;
        if (face === 1) { f = 1 + .08 * Math.sin(Math.PI * Math.min(1, t * .95)); dy = .014 * t * t * t }
        else if (face === 2) { f = 1 + .10 * Math.pow(t, 1.3) * SS(.1, .55, ax); dy = .006 * Math.pow(t, 4) }
        else if (face === 3) { f = 1 - .12 * Math.pow(t, 1.6); dy = -.016 * t * t * t * (1 - SS(0, .5, ax)) }
        x = H.cx + (x - H.cx) * (1 + (f - 1) * w); y += dy * w }
      A[i * 3] = x; A[i * 3 + 1] = y; A[i * 3 + 2] = b[i * 3 + 2];
    }
    P.needsUpdate = true; geo.computeBoundingSphere();
  };
  const V = () => new THREE.Vector3(), M4 = () => new THREE.Matrix4();
  const segDist = (p, a, b) => { const ab = V().subVectors(b, a), t = Math.max(0, Math.min(1, V().subVectors(p, a).dot(ab) / ab.lengthSq())); return [p.distanceTo(V().copy(a).addScaledVector(ab, t)), t] };
  /* 骨頭 → 剛性變換（綁定模型座標 → 世界），和 SkinnedMesh.boneTransform 同一套 */
  function boneT(sk, bi, out) { return out.copy(sk.matrixWorld).multiply(sk.bindMatrixInverse).multiply(M4().multiplyMatrices(sk.skeleton.bones[bi].matrixWorld, sk.skeleton.boneInverses[bi])).multiply(sk.bindMatrix) }
  F1.boneT = boneT;
  /* 碰撞體（世界座標）：[骨A, 骨B, 半徑, 種類]；半徑由綁定姿勢的身體頂點量（取最大值＋2 mm，保守包住） */
  function capsDef(C) {
    const sk = C.sk, bones = sk.skeleton.bones, bi = n => bones.findIndex(b => new RegExp('(^|:|mixamorig)' + n + '$').test(b.name));
    const g = sk.geometry, P = g.attributes.position, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight, n = P.count, v = V();
    // 綁定姿勢（模型座標）骨頭位置：從 boneInverse 反推
    const bp = i => V().setFromMatrixPosition(M4().copy(sk.skeleton.boneInverses[i]).invert());
    const defs = [['LeftArm', 'LeftForeArm', 'limb'], ['LeftForeArm', 'LeftHand', 'limb'], ['LeftHand', 'LeftHandMiddle2', 'limb'], ['RightArm', 'RightForeArm', 'limb'], ['RightForeArm', 'RightHand', 'limb'], ['RightHand', 'RightHandMiddle2', 'limb'],
      ['LeftUpLeg', 'LeftLeg', 'limb'], ['RightUpLeg', 'RightLeg', 'limb'], ['Hips', 'Spine', 'pelvis'], ['LeftShoulder', 'LeftArm', 'shoulder'], ['RightShoulder', 'RightArm', 'shoulder'], ['Hips', 'Spine1', 'torso'], ['Spine1', 'Neck', 'torso'], ['Head', 'HeadTop_End', 'head']];
    const out = [];
    for (const [a, b, kind] of defs) {
      const ia = bi(a), ib = bi(b); if (ia < 0 || ib < 0) continue; const A = bp(ia), B = bp(ib);
      // 屬於這段的頂點：對骨 A（手掌含手指）權重 > .5
      const own = new Set([ia]); if (/Hand$/.test(a)) bones.forEach((bb, k) => { if (new RegExp(a.replace('Hand', 'Hand') + '\\w').test(bb.name.replace(/^.*:/, ''))) own.add(k) });
      if (kind === 'torso' || kind === 'pelvis') { ['Spine', 'Spine1', 'Spine2', 'Hips'].forEach(nm => { const k = bi(nm); if (k >= 0) own.add(k) }) }
      let r = 0;
      for (let i = 0; i < n; i++) { let w = 0; for (let c = 0; c < 4; c++) if (own.has(SI.array[i * 4 + c])) w += SW.array[i * 4 + c]; if (w < .5) continue;
        v.fromBufferAttribute(P, i); const [d, t] = segDist(v, A, B); if (t <= 0 || t >= 1) { if (d > .2) continue } r = Math.max(r, d) }
      out.push({ ia, ib, r: r + .002, kind, A0: A, B0: B });
    }
    return out;
  }
  F1.capsDef = capsDef;
  /* 初始化（setHair 拿到網格後呼叫）：h＝頭髮 Mesh（掛在 C.head 下） */
  F1.init = function (C, h, sway, hairShade) {
    const sk = C.sk, bones = sk.skeleton.bones, bi = n => bones.findIndex(b => new RegExp('(^|:|mixamorig)' + n + '$').test(b.name));
    const NB = sway.bones, rigid = sway.rigid.map(bi);
    const u = { uBF: { value: 0 }, uL: { value: Array.from({ length: NB }, () => M4()) }, uCa: { value: Array.from({ length: NCAP }, () => new THREE.Vector4(0, -99, 0, 0)) }, uCapB: { value: new THREE.Vector2(.008, .003) }, uCb: { value: Array.from({ length: NCAP }, () => V().set(0, -99, 0)) }, uGp: { value: new THREE.Vector4(0, 1, 0, -1e4) } };  // 12-15 地圖：uGp＝地面平面（頭髮座標的法線 xyz、距離 w），頂點不低於地面
    const caps = C.f1caps || (C.f1caps = capsDef(C));
    const chains = sway.chains.map((c, ci) => ({ anchorW: c.anchorW, J: c.joints.map(j => V().fromArray(j)), Jc: (c.jointsC || c.joints).map(j => V().fromArray(j)), x: null, xp: null, kind: c.kind, b0: 0 }));  // Jc＝預設頭大小時的關節位置（算碰撞的靜止間隙用）
    let b0 = rigid.length; for (const c of chains) { c.b0 = b0; b0 += c.J.length - 1 }
    if (rigid.some(i => i < 0)) console.log('ERR F1 rigid bone missing', sway.rigid);
    h.userData.f1 = { u, NB, rigid, caps, chains, T: rigid.map(() => M4()), A: chains.map(() => M4()), clear: null, headBind: V().fromArray(sway.bind.Head) };
    h.material.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
attribute vec4 _bonei;attribute vec4 _bonew;uniform mat4 uL[${NB}];uniform vec4 uCa[${NCAP}];uniform vec3 uCb[${NCAP}];uniform vec2 uCapB;uniform vec4 uGp;`)
        .replace('#include <beginnormal_vertex>', `mat4 bM=uL[int(_bonei.x)]*_bonew.x+uL[int(_bonei.y)]*_bonew.y+uL[int(_bonei.z)]*_bonew.z+uL[int(_bonei.w)]*_bonew.w;
vec3 objectNormal=normalize(mat3(bM)*vec3(normal));
#ifdef USE_TANGENT
vec3 objectTangent=vec3(tangent.xyz);
#endif`)
        .replace('#include <begin_vertex>', `vec3 transformed=(bM*vec4(position,1.)).xyz;
for(int k=0;k<${NCAP};k++){vec3 a=uCa[k].xyz,b=uCb[k];float r=uCa[k].w;if(r<=0.)continue;vec3 ab=b-a;float t=clamp(dot(transformed-a,ab)/dot(ab,ab),0.,1.);vec3 c=a+ab*t,e=transformed-c;float L=length(e);if(L<r+uCapB.y&&L>1e-6){float uu=clamp((L-r+uCapB.x)/(uCapB.x+uCapB.y),0.,1.);transformed=c+e/L*(r+uCapB.y*pow(uu,(uCapB.x+uCapB.y)/uCapB.y));}}
{float gd=dot(transformed,uGp.xyz);if(gd<uGp.w)transformed+=uGp.xyz*(uGp.w-gd);}`);
      if (hairShade) hairShade(sh, h);
      // 檢查用：uBF＝1 時背面塗洋紅（看得到洋紅＝看進頭髮殼的內側＝有開口）
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uBF;').replace('#include <dithering_fragment>', '#include <dithering_fragment>\nif(uBF>.5&&!gl_FrontFacing)gl_FragColor=vec4(1.,0.,1.,1.);');
    };
    h.material.needsUpdate = true;
  };
  /* 每幀：剛性骨矩陣、鏈模擬、碰撞膠囊 */
  const _Mhi = M4(), _T = M4(), _a = V(), _b = V(), _q = new THREE.Quaternion();
  /* 12-11 代理C：臉旁細髮改成跟頭固定（maxFace 0）：它們靜止時離下顎、耳下只有 2～3 mm，實測擺 3° 轉身急停就壓進下顎約 1 mm、8° 約 2.8 mm；製作人先前說過頭髮靜態也可以 */
  F1.SW = { grav: .6, ks: 14, damp: 5, sub: 3, maxFace: 0, maxBack: 50 * Math.PI / 180, inFace: 0, fwFace: 2 * Math.PI / 180, bkFace: 3 * Math.PI / 180, ksFace: 45 };
  F1.resetSim = h => { const S_ = h.userData.f1; if (S_) for (const c of S_.chains) c.x = null };
  F1.update = function (C, h, dt) {
    const S_ = h.userData.f1; if (!S_) return; const sk = C.sk, u = S_.u;
    C.root.updateMatrixWorld(true); h.updateMatrixWorld(true);
    _Mhi.copy(h.matrixWorld).invert();
    S_.rigid.forEach((b, k) => { boneT(sk, b, S_.T[k]); u.uL.value[k].multiplyMatrices(_Mhi, S_.T[k]) });
    // 膠囊（世界）
    const bones = sk.skeleton.bones, capW = S_.caps.map(c => ({ A: V().setFromMatrixPosition(bones[c.ia].matrixWorld), B: V().setFromMatrixPosition(bones[c.ib].matrixWorld), r: c.r * V().setFromMatrixScale(sk.matrixWorld).x, kind: c.kind }));
    // 綁定姿勢時各粒子離各膠囊軸的距離 d0、離身體最近距離 rp（第一次算；綁定模型座標）
    if (!S_.clear) S_.clear = S_.chains.map(c => c.Jc.map(j => { const d0 = S_.caps.map(cp => segDist(V().copy(j), cp.A0, cp.B0)[0]); const rp = Math.max(0, Math.min(...d0.map((d, q) => d - S_.caps[q].r))); return d0.map((d, q) => Math.min(d - .002, S_.caps[q].r + rp)) }));
    const SW = F1.SW, steps = SW.sub, h_ = Math.min(dt, 1 / 20) / steps, sc = V().setFromMatrixScale(sk.matrixWorld).x;
    const ground = (C.groundY !== undefined ? C.groundY : 0);
    // 12-15 地圖（Astra 審查 #106：前滾時長髮穿地）：除了鏈的關節，每個頂點也不低於地面（GPU 端；平面換到頭髮座標）。創角頁沒給 groundY 就不夾
    if (C.groundY !== undefined) { const nL = V().set(0, 1, 0).transformDirection(_Mhi), hp = V().setFromMatrixPosition(h.matrixWorld); hp.y = ground + .012; hp.applyMatrix4(_Mhi); u.uGp.value.set(nL.x, nL.y, nL.z, nL.dot(hp)) } else u.uGp.value.set(0, 1, 0, -1e4);
    for (const c of S_.chains) {
      const A = S_.A[S_.chains.indexOf(c)].set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0); for (const [k, w] of c.anchorW) { const e = S_.T[k].elements, o = A.elements; for (let q = 0; q < 16; q++) o[q] += w * e[q] }  // 錨點＝根關節處皮膚權重混合的剛性變換
      const Aw = c.J.map(j => V().copy(j).applyMatrix4(A)); // 錨定姿勢下各關節世界位置
      if (!c.x) { c.x = Aw.map(p => p.clone()); c.xp = Aw.map(p => p.clone()) }
      const n = c.J.length, Ls = []; for (let k = 1; k < n; k++) Ls.push(Aw[k].distanceTo(Aw[k - 1]));
      const ci = S_.chains.indexOf(c), cl = S_.clear[ci];
      // 重力：錨骨歪了（低頭、彎腰）時，鏈的「靜止方向」部分轉回世界下方
      const aDown = V(0, -1, 0).transformDirection(A), gq = new THREE.Quaternion().setFromUnitVectors(aDown, V(0, -1, 0)); gq.slerp(new THREE.Quaternion(), 1 - SW.grav);
      const kap = 1 - Math.exp(-(c.kind === 'face' ? SW.ksFace : SW.ks) * h_), dmp = Math.exp(-SW.damp * h_);
      for (let s = 0; s < steps; s++) {
        c.x[0].copy(Aw[0]); c.xp[0].copy(Aw[0]);
        for (let k = 1; k < n; k++) {
          const x = c.x[k], xp = c.xp[k], vel = V().subVectors(x, xp).multiplyScalar(dmp);
          const dir = V().subVectors(Aw[k], Aw[k - 1]).normalize().applyQuaternion(gq);
          const tgt = V().copy(c.x[k - 1]).addScaledVector(dir, Ls[k - 1]);
          xp.copy(x); x.add(vel).addScaledVector(V().subVectors(tgt, x), kap);
        }
        for (let it = 0; it < 2; it++) for (let k = 1; k < n; k++) {
          const x = c.x[k], p = c.x[k - 1], d = V().subVectors(x, p), L = d.length() || 1e-6; x.copy(p).addScaledVector(d, Ls[k - 1] / L);
          // 碰撞：離各膠囊軸不比「綁定姿勢的距離」和「膠囊半徑＋這節頭髮厚度」兩者中較小的更近
          capW.forEach((cp, q) => { const [dd, t] = segDist(x, cp.A, cp.B), need = cl[k][q] * sc; if (dd < need) { const cc = V().copy(cp.A).lerp(cp.B, t), e = V().subVectors(x, cc); const el = e.length(); if (el > 1e-6) x.copy(cc).addScaledVector(e, need / el) } });
          if (x.y < ground + .01) x.y = ground + .01;
          // 12-11 角度上限：每節相對「錨定靜止方向」最多偏 maxA（臉旁細髮 25°：大動作（翻滾、旋轉）時不會甩進臉、脖子；背後長髮 50°）
          const r0 = V().subVectors(Aw[k], Aw[k - 1]).normalize(), dv = V().subVectors(x, p), dl = dv.length() || 1e-6; dv.multiplyScalar(1 / dl);
          if (c.kind === 'face') { // 往頭（臉頰、下巴）那一側不偏：髮束不會被甩進臉；往後、往外、往下擺不受限
            const hp = V().copy(S_.headBind).applyMatrix4(A), hu = V(0, 1, 0).transformDirection(A), hc = V().copy(hp).addScaledVector(hu, V().subVectors(p, hp).dot(hu)), inw = V().subVectors(hc, p); inw.addScaledVector(r0, -inw.dot(r0)); const il = inw.length();
            if (il > 1e-6) { inw.multiplyScalar(1 / il); const di = dv.dot(inw), lim = Math.sin(F1.SW.inFace); if (di > lim) { dv.addScaledVector(inw, lim - di).normalize(); x.copy(p).addScaledVector(dv, Ls[k - 1]) } }
            // 往臉的正前方（頭的 +z）也不偏：髮束在臉頰旁，往前甩就會壓進臉頰、下巴；只許往後、往外、往下擺
            const fw = V(0, 0, 1).transformDirection(A); fw.addScaledVector(r0, -fw.dot(r0)); const fl = fw.length();
            if (fl > 1e-6) { fw.multiplyScalar(1 / fl); const df = dv.dot(fw), lf = Math.sin(F1.SW.fwFace); if (df > lf) { dv.addScaledVector(fw, lf - df).normalize(); x.copy(p).addScaledVector(dv, Ls[k - 1]) }
              // 代理C 12-11：往後（耳朵、下顎、頸側）也只許偏 bkFace：轉身時髮束慣性往後甩會壓進下顎／耳下（原本最深 4.8 mm）
              const db = -dv.dot(fw), lb = Math.sin(F1.SW.bkFace); if (db > lb) { dv.addScaledVector(fw, db - lb).normalize(); x.copy(p).addScaledVector(dv, Ls[k - 1]) } } }
          const maxA = c.kind === 'face' ? F1.SW.maxFace : F1.SW.maxBack, ang = Math.acos(Math.max(-1, Math.min(1, r0.dot(dv))));
          if (ang > maxA) { const ax = V().crossVectors(r0, dv); if (ax.lengthSq() < 1e-12) ax.set(1, 0, 0); ax.normalize(); x.copy(p).addScaledVector(r0.applyAxisAngle(ax, maxA), Ls[k - 1]) }
        }
      }
      // 骨頭矩陣：骨 k＝關節 k→k+1；W(p)＝x_k＋R·A_lin·(p−J_k)
      const Alin = M4().extractRotation(A), s3 = V().setFromMatrixScale(A);
      for (let k = 0; k < n - 1; k++) {
        const r0 = V().subVectors(Aw[k + 1], Aw[k]).normalize(), r1 = V().subVectors(c.x[k + 1], c.x[k]).normalize();
        _q.setFromUnitVectors(r0, r1);
        const W = M4().makeTranslation(c.x[k].x, c.x[k].y, c.x[k].z).multiply(M4().makeRotationFromQuaternion(_q)).multiply(M4().copy(A).setPosition(0, 0, 0)).multiply(M4().makeTranslation(-c.J[k].x, -c.J[k].y, -c.J[k].z));
        u.uL.value[c.b0 + k].multiplyMatrices(_Mhi, W);
      }
    }
    // 每頂點膠囊：手臂 6、大腿 2（換到頭髮本地座標）
    const hs = V().setFromMatrixScale(h.matrixWorld).x; let k = 0;
    if (!S_.rv) S_.rv = F1.capRv(h.geometry, S_.caps);
    capW.forEach((cp, q) => { if (!(cp.kind === 'limb' || cp.kind === 'pelvis' || cp.kind === 'shoulder') || k >= NCAP) return; _a.copy(cp.A).applyMatrix4(_Mhi); _b.copy(cp.B).applyMatrix4(_Mhi); u.uCa.value[k].set(_a.x, _a.y, _a.z, Math.min(cp.r, S_.rv[q]) * sc0(sk) / hs); u.uCb.value[k].copy(_b); k++ });
    u.uCapB.value.set(CAPB[0] * sc0(sk) / hs, CAPB[1] * sc0(sk) / hs);  // 代理C 12-11：保序軟推擠的內／外帶寬（世界公尺 → 頭髮本地）
    S_.capW = capW;
  };
  const sc0 = sk => V().setFromMatrixScale(sk.matrixWorld).x;
  /* 每根膠囊：綁定姿勢下頭髮點離軸最近距離 − 2 mm（四肢不縮：頭髮綁定時本來就離手腳很遠；骨盆、肩膀會縮到不碰靜止的頭髮） */
  F1.capRv = function (g, caps) {
    const b = g.userData.base || g.attributes.position.array, n = b.length / 3, out = caps.map(c => c.kind === 'limb' ? 9 : 9);
    caps.forEach((c, q) => { if (c.kind !== 'pelvis' && c.kind !== 'shoulder') return; const A = c.A0, B = c.B0, abx = B.x - A.x, aby = B.y - A.y, abz = B.z - A.z, L2 = abx * abx + aby * aby + abz * abz; let m = 9;
      for (let i = 0; i < n; i++) { const px = b[i * 3] - A.x, py = b[i * 3 + 1] - A.y, pz = b[i * 3 + 2] - A.z; let t = (px * abx + py * aby + pz * abz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t; const d = Math.hypot(px - abx * t, py - aby * t, pz - abz * t); if (d < m) m = d }
      out[q] = Math.max(.005, m - .002) });
    return out;
  };
  /* CPU 版蒙皮（驗證穿模用，跟著色器同公式）：回傳世界座標 Float32Array；geo 可給別一級（同骨頭、同膠囊） */
  F1.skinCPU = (C, h, idx, out) => F1.skinCPUgeo(C, h, h.geometry, idx, out);
  F1.skinCPUgeo = function (C, h, g, idx, out) {
    const S_ = h.userData.f1, P = g.attributes.position.array, BI = g.attributes._bonei.array, BW = g.attributes._bonew.array, L = S_.u.uL.value, Ca = S_.u.uCa.value, Cb = S_.u.uCb.value, Mw = h.matrixWorld.elements;
    const Le = L.map(m => m.elements), nc = Ca.length;
    for (let n = 0; n < idx.length; n++) {
      const i = idx[n], x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; let qx = 0, qy = 0, qz = 0;
      for (let c = 0; c < 4; c++) { const w = BW[i * 4 + c] / 255; if (!w) continue; const e = Le[BI[i * 4 + c]]; qx += w * (e[0] * x + e[4] * y + e[8] * z + e[12]); qy += w * (e[1] * x + e[5] * y + e[9] * z + e[13]); qz += w * (e[2] * x + e[6] * y + e[10] * z + e[14]) }
      for (let k = 0; k < nc; k++) { const r = Ca[k].w; if (r <= 0) continue; const ax = Ca[k].x, ay = Ca[k].y, az = Ca[k].z, bx = Cb[k].x - ax, by = Cb[k].y - ay, bz = Cb[k].z - az;
        let t = ((qx - ax) * bx + (qy - ay) * by + (qz - az) * bz) / (bx * bx + by * by + bz * bz); t = t < 0 ? 0 : t > 1 ? 1 : t; const cx = ax + bx * t, cy = ay + by * t, cz = az + bz * t, ex = qx - cx, ey = qy - cy, ez = qz - cz, L2 = Math.hypot(ex, ey, ez);
        const ba = S_.u.uCapB.value.x, bc = S_.u.uCapB.value.y; if (L2 < r + bc && L2 > 1e-6) { const uu = Math.min(1, Math.max(0, (L2 - r + ba) / (ba + bc))), Ln = r + bc * Math.pow(uu, (ba + bc) / bc); qx = cx + ex / L2 * Ln; qy = cy + ey / L2 * Ln; qz = cz + ez / L2 * Ln } }
      out[n * 3] = Mw[0] * qx + Mw[4] * qy + Mw[8] * qz + Mw[12]; out[n * 3 + 1] = Mw[1] * qx + Mw[5] * qy + Mw[9] * qz + Mw[13]; out[n * 3 + 2] = Mw[2] * qx + Mw[6] * qy + Mw[10] * qz + Mw[14];
    }
    return out;
  };
})();
