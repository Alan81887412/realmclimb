// 交給 shot.mjs 的 EVAL，在獨立頁面執行。等背景載入完成才凍結時間。
(async () => {
  const d = window.__dbg, { MOBS, P, CB, gridH, walkTop, waterAt, blocked } = d;
  const expected = 'boar deer bison capy heron wolf croc lynx porc ibex'.split(' ');
  const ready = () => expected.every(sp => MOBS.some(m => m.sp === sp));
  for (let i = 0; !ready() && i < 600; i++) await new Promise(ok => setTimeout(ok, 500));
  if (!ready()) throw Error('生物載入不完整：' + expected.filter(sp => !MOBS.some(m => m.sp === sp)));
  d.manual(true);
  const all = MOBS.slice(), groups = new Map();
  for (const m of all) {
    if (!groups.has(m.sp)) groups.set(m.sp, []);
    groups.get(m.sp).push(m);
  }

  // 在實際地形找乾燥、無障礙的起點，四種場景共用相同的選點標準。
  function findSites() {
    const sites = {};
    const dry = (x, y) => waterAt(x, y) <= gridH(x, y);
    const free = (x, y) => dry(x, y) && !blocked(x, y, gridH(x, y), true);
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let x = 200; x < 1000 && !(sites.flat && sites.slope && sites.bank); x += 4) {
      for (let y = 190; y < 950; y += 4) {
        if (!free(x, y) || !dirs.every(([a,b]) => free(x+a, y+b))) continue;
        const slope = Math.hypot(gridH(x+2,y)-gridH(x-2,y), gridH(x,y+2)-gridH(x,y-2)) / 4;
        if (dirs.some(([a,b]) => !dry(x+4*a, y+4*b))) sites.bank ??= [x,y];
        else if (slope < .03) sites.flat ??= [x,y];
        else if (slope > .2 && slope < .45) sites.slope ??= [x,y];
      }
    }
    for (const house of d.PLACE) {
      if (house.k !== 'A-21') continue;
      for (const [a,b] of dirs) {
        for (let r = 2; r <= 15; r++) {
          const x = house.X + a*r, y = house.Y + b*r;
          if (free(x,y) && free(x-a,y-b) && blocked(x-2*a,y-2*b,gridH(x-2*a,y-2*b),true)) {
            sites.house = [x,y];
            break;
          }
        }
        if (sites.house) break;
      }
      if (sites.house) break;
    }
    if (Object.keys(sites).length !== 4) throw Error('未找到全部場景：' + JSON.stringify(sites));
    return sites;
  }

  const v = new THREE.Vector3();
  function observe(m) {
    const bones = [];
    m.g.updateMatrixWorld(true);
    m.g.traverse(b => {
      if (b.isBone && !b.children.some(c => c.isBone)) bones.push(b);
    });
    bones.sort((a,b) => a.matrixWorld.elements[13] - b.matrixWorld.elements[13]);
    if (bones.length < 4) throw Error(m.sp + ' 末端骨頭不足');
    const feet = bones.slice(0,4).map(b => ({ b, min: Infinity, samples: [] }));
    return { m, feet, x: m.X, y: m.Y, path: [], stuck: false };
  }

  function measure(s, row) {
    const { m, feet, path } = s;
    const half = Math.max(0,(m.spec.len||1)*.4-.35);
    const dx = Math.sin(m.head)*half, dy = Math.cos(m.head)*half;
    let hit = false;
    for (const k of [-1,-.5,0,.5,1]) {
      if (blocked(m.X+k*dx, m.Y+k*dy, m.y, true)) hit = true;
    }
    if (hit) row.clip++;
    const dist = Math.hypot(m.X-s.x, m.Y-s.y);
    s.x = m.X;
    s.y = m.Y;
    const walking = m.cb && m.cb.st !== 'roam' ? m.cb.st === 'chase' : m.st === 'walk';
    if (walking) path.push(dist);
    else path.length = 0;
    if (path.length > 90) path.shift();
    const stuck = path.length === 90 && path.reduce((a,b) => a+b, 0) < .1;
    if (stuck && !s.stuck) row.stuck++;
    s.stuck = stuck;

    m.g.updateMatrixWorld(true);
    let low = Infinity;
    for (const foot of feet) {
      v.setFromMatrixPosition(foot.b.matrixWorld);
      const x = v.x+600, y = 550-v.z, h = v.y-walkTop(x,y,m.y+.05);
      low = Math.min(low,h);
      foot.min = Math.min(foot.min,h);
      if (dist > 0 && foot.prev) {
        const prev = foot.prev;
        foot.samples.push([prev.h,h,Math.hypot(x-prev.x,y-prev.y)/dist]);
      }
      foot.prev = { x,y,h };
    }
    row.heights.push(low);
  }

  function run(mobs, frames, row, attack) {
    const states = mobs.map(observe);
    for (let i = 0; i < frames; i++) {
      const x = P.X, y = P.Y, start = CB.log.length;
      d.frame(1,1/30);
      for (const s of states) measure(s,row);
      if (attack && !CB.log.slice(start).some(e => e[0] === 'hurt')) {
        row.push += Math.hypot(P.X-x,P.Y-y);
      }
    }
    // 同一隻腳的前後兩格都要貼地，速度比中的時間間隔可約掉。
    for (const s of states) for (const foot of s.feet) {
      const limit = foot.min + .035;
      for (const [a,b,ratio] of foot.samples) if (a < limit && b < limit) row.ratios.push(ratio);
    }
  }

  function median(a) {
    if (!a.length) return null;
    a.sort((x,y) => x-y);
    return (a[(a.length-1)>>1]+a[a.length>>1])/2;
  }

  const sites = findSites(), rows = [], initialHp = CB.hp;
  const render = d.renderer.render;
  try {
    // 省略繪圖，仍逐格執行遊戲邏輯並更新受測骨架的世界矩陣。
    d.renderer.render = () => {};
    for (const [sp, group] of groups) {
      const m = group[0], attack = sp === 'wolf' || sp === 'boar';
      const row = { sp, clip: 0, heights: [], ratios: [], stuck: 0, push: attack ? 0 : null };
      MOBS.splice(0,MOBS.length,m);
      for (const [x,y] of Object.values(sites)) {
        d.teleport(x+35,y);
        Object.assign(m, { X:x, Y:y, hx:x, hy:y, y:gridH(x,y), st:'idle', t:0, v1:0, head:0 });
        m.mix.stopAllAction();
        m.acts[m.spec.clips[0]].reset().play();
        m.mix.update(0);
        m.g.rotation.set(0,0,0);
        m.pp = m.pl = 0;
        if (m.cb) Object.assign(m.cb, { st:'roam', agg:false });
        run([m],300,row,false);
      }
      if (attack) {
        if (group.length < 3) throw Error(sp + ' 圍攻數量不足');
        MOBS.splice(0,MOBS.length,...group.slice(0,3));
        d.teleport(250,385);
        d.cbSpawnWolves(3,sp);
        run(MOBS,240,row,true);
        // 遠離敵人讓遊戲釋放圍攻名額，等擊退、死亡與暈眩等狀態結束。
        d.teleport(350,385);
        for (let i = 0; i < 150; i++) d.frame(1,1/30);
        CB.hp = initialHp;
      }
      const { clip, heights, ratios, stuck, push } = row;
      rows.push({ sp, clip, height:{ median:median(heights), min:Math.min(...heights), max:Math.max(...heights) },
        slip:median(ratios), stuck, push });
    }
  } finally {
    d.renderer.render = render;
    MOBS.splice(0,MOBS.length,...all);
  }
  window.__creatures = rows;
  console.log('scn CREATURES '+JSON.stringify(rows));
})();
