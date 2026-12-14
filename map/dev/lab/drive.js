// 遊戲端播放模組：只播放烤好的片段，不做任何腿部解算。
// 用法：const d = new ClipDriver(model, clips, META); 每格 d.update(dt, 速度, 轉向角速度)
import * as THREE from 'three';

export const META = {           // 片段原生參數（模型單位）；跟 gait.js 一致
  idle:   { T: 3.0,  stride: 0 },
  walk:   { T: 0.95, stride: 0.86, stopPh: [0.35, 0.875] },   // stopPh：最接近站姿的相位（離線量出）
  trot:   { T: 0.56, stride: 1.30, stopPh: [0.225, 0.75] },
  gallop: { T: 0.46, stride: 2.05, stopPh: [0.25] },
};
const near = (ph, list, tol) => list.some(x => { const d = Math.abs(ph - x); return Math.min(d, 1 - d) < tol; });
const LOCO = ['walk', 'trot', 'gallop'];

export class ClipDriver {
  constructor(model, clips, meta = META, opt = {}) {
    this.model = model; this.meta = meta;
    this.mixer = new THREE.AnimationMixer(model);
    this.act = {};
    for (const k in clips) {
      const a = this.mixer.clipAction(clips[k]); a.play(); a.timeScale = 0; a.setEffectiveWeight(k === 'idle' ? 1 : 0);
      this.act[k] = a;
    }
    this.w = { idle: 1, walk: 0, trot: 0, gallop: 0 };
    this.phase = 0; this.idleT = 0; this.gait = 'idle'; this.wSm = 0; this.vSm = 0;
    this.o = Object.assign({ fade: 0.3, fadeIdle: 0.4, up: [1.45, 3.3], hyst: 0.12, stopV: 0.25, turnStep: 0.35, lean: 0.12 }, opt);
    const B = {}; model.traverse(o => { if (o.isBone) B[o.name] = o; }); this.B = B;
  }

  pickGait(v, w) {
    const o = this.o, g = this.gait;
    if (v < o.stopV && Math.abs(w) > o.turnStep) return 'walk';         // 原地轉身：踏步
    if (v < o.stopV * (g === 'idle' ? 1.2 : 0.8)) return 'idle';
    const [a, b] = o.up, h = o.hyst;
    if (g === 'gallop') return v > b - h ? 'gallop' : v > a ? 'trot' : 'walk';
    if (g === 'trot') return v > b + h ? 'gallop' : v > a - h ? 'trot' : 'walk';
    return v > b + h ? 'gallop' : v > a + h ? 'trot' : 'walk';
  }

  update(dt, v, yawRate) {
    const o = this.o;
    // 還原上一格的轉彎傾斜（混合器在值沒變時不會重寫骨頭，額外旋轉會累積）
    if (this.saved) { for (const [b, q] of this.saved) b.quaternion.copy(q); this.saved = null; }
    this.vSm += (v - this.vSm) * Math.min(1, dt * 10);
    this.wSm += (yawRate - this.wSm) * Math.min(1, dt * 6);
    const want = this.pickGait(this.vSm, this.wSm), cur = this.gait;
    let seekStop = false;
    if (want !== cur) {
      if (cur === 'idle') {                                    // 起步：從最接近站姿的相位開始
        if (this.w.walk + this.w.trot + this.w.gallop < 0.05) this.phase = this.meta.walk.stopPh[0];
        this.gait = 'walk';
      } else if (want === 'idle') {                            // 停下：等到最接近站姿的那一步才收
        if (near(this.phase, this.meta[cur].stopPh, 0.035)) this.gait = 'idle'; else seekStop = true;
      } else {                                                 // 步態切換：只在落腳狀態相近的相位
        const both = cur !== 'gallop' && want !== 'gallop';
        if (near(this.phase, both ? [0, 0.5] : [0], 0.06)) this.gait = want;
      }
    }
    // 權重往目標線性移動
    let s = 0;
    for (const k in this.w) { const tgt = k === this.gait ? 1 : 0; const d = dt / (this.gait === 'idle' || k === 'idle' ? o.fadeIdle : o.fade); this.w[k] += Math.max(-d, Math.min(d, tgt - this.w[k])); s += this.w[k]; }
    for (const k in this.w) this.w[k] /= s;
    // 共用相位：頻率 = 各步態依權重平均（播放速度限制在原生的 0.6～1.5 倍）
    // 步頻完全跟實際速度（沒有下限 → 起步時慢慢踏，不會原地空踏）；只有「找停步相位」與原地轉身時給最低步頻
    const vEff = Math.max(this.vSm, Math.abs(this.wSm) * 0.9);
    let f = 0, wl = 0;
    for (const k of LOCO) { const m = this.meta[k]; if (!this.w[k]) continue;
      let lo = seekStop ? 0.6 / m.T : 0;
      const fk = Math.min(1.5 / m.T, Math.max(lo, vEff / m.stride)); f += this.w[k] * fk; wl += this.w[k]; }
    if (wl > 0) this.phase = (this.phase + dt * f / wl) % 1;
    this.idleT = (this.idleT + dt) % this.meta.idle.T;
    for (const k in this.act) {
      const a = this.act[k], m = this.meta[k];
      a.time = k === 'idle' ? this.idleT : this.phase * m.T;
      a.setEffectiveWeight(this.w[k]);
    }
    this.mixer.update(0);
    this.applyLean();
  }

  // 轉彎：脊椎、頭頸往彎內側，跑快時身體內傾（只動軀幹，不動腿）
  applyLean() {
    const B = this.B, w = this.wSm, v = this.vSm;
    const bend = Math.max(-0.2, Math.min(0.2, w * this.o.lean));
    const up = new THREE.Vector3(0, 1, 0);
    this.saved = ['spine2', 'spine_04', 'neck1', 'root'].filter(n => B[n]).map(n => [B[n], B[n].quaternion.clone()]);
    const rot = (b, axisW, ang) => { if (!b) return; b.updateWorldMatrix(true, false);
      const pq = b.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
      const ax = axisW.clone().applyQuaternion(pq).normalize();
      b.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(ax, ang)); b.updateMatrixWorld(true); };
    rot(B['spine2'], up, bend * 0.35); rot(B['spine_04'], up, bend * 0.35); rot(B['neck1'], up, bend * 0.5);
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(this.model.getWorldQuaternion(new THREE.Quaternion()));
    rot(B['root'], fwd, Math.max(-0.12, Math.min(0.12, -v * w * 0.04)));
  }
}
