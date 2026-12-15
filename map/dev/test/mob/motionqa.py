"""正式地圖四足實戰。從儲存庫根目錄執行，環境同 smoke.py。"""
import argparse
import json
import math
import subprocess
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from statistics import median

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'smoke'))
from smoke import Local, ROOT, scripts

NAMES = {'wolf': '灰狼', 'boar': '野豬', 'lynx': '夜鉤猞'}
REPORT = ROOT / 'map/dev/docs/motion_qa_1215.md'
TEST = r"""async ({sp, wall, count}) => {
  const d=__dbg, {CB,P,keys}=d, T=THREE, V=T.Vector3, Q=T.Quaternion, hz=30
  d.renderer.render=()=>{}
  if(T.REVISION!=='128')throw Error('需要 r128')
  const clips=(await (await fetch('c/'+sp+'_support.json')).json()).clips
  const m=d.MOBS.find(b=>b.sp===sp), r=m.rig, c=m.cb
  if(!r||!c)throw Error(sp+' 尚未接上近景戰鬥')
  // 東牆內側的乾地，主角背靠城牆。空地沿用 smoke 的灰狼站。
  window.qaSeed=1215
  d.teleport(...(wall?[629.7,286.4]:[250,385]))
  d.cam.yaw=1
  d.cbSpawnWolves(1,sp)
  if(wall){m.X=m.hx=617.7;m.Y=m.hy=286.4}
  // 只固定起始方向、第一輪選招與追擊時間，狀態與位移由遊戲推進。
  const moves=Object.keys(c.moves).filter(k=>k!=="lynx_miss")
  c.force=wall?moves.slice():moves.slice().reverse()
  c.cd=wall?1.65:1.35
  m.head=Math.atan2(P.X-m.X,P.Y-m.Y)
  P.head=m.head+Math.PI
  const hp=CB.hp, start=[P.X,P.Y,m.X,m.Y]
  if(wall)d.cbPress('block')
  // 擷取本格實際取樣時間與混合權重，包括撲擊內部的跳躍分段。
  const sample=r.sample, update=r.gait.update
  let clip, clock, weight, contacts
  r.sample=(a,t,b,v,k=0)=>{
    clip=k>=.5?b:a;clock=k>=.5?v:t;weight=Math.max(1-k,k)
    return sample(a,t,b,v,k)
  }
  r.gait.update=(...args)=>contacts=update(...args)
  const skin=r.skin,{position,skinIndex,skinWeight}=skin.geometry.attributes
  const bones=skin.skeleton.bones, root=bones.find(b=>b.name==='root')
  // r128 權重可能是正規化整數。沿用 rig.vertex 的綁定空間與世界矩陣。
  const vertices=Array.from({length:position.count},(_,i)=>{
    const bind=new V().fromBufferAttribute(position,i).applyMatrix4(skin.bindMatrix)
    const weights=[]
    let sum=0
    for(let j=i*4;j<i*4+4;j++){
      const k=skinIndex.array[j],w=skinWeight.array[j]
      if(!w)continue
      weights.push({bone:bones[k],w,p:bind.clone().applyMatrix4(skin.skeleton.boneInverses[k])})
      sum+=w
    }
    for(const b of weights)b.w/=sum
    return {weights,part:weights.reduce((a,b)=>a.w>b.w?a:b).bone.name}
  })
  // 只量城牆本體碰撞盒，不含角色半徑膨脹或城垛。
  const walls=__v6.WSEG.map(([ax,ay,bx,by,base])=>{
    const l=Math.hypot(bx-ax,by-ay)
    const box=d.COLS.get(Math.floor((ax+bx)/2/d.CELL)*1000+Math.floor((ay+by)/2/d.CELL))
      ?.find(b=>b.x===(ax+bx)/2&&b.y===(ay+by)/2&&Math.abs(b.hl-l/2)<.001)
    if(!box)throw Error('找不到城牆碰撞盒')
    return {...box,low:base-1.5}
  })
  function inside(w,x,y){
    const dx=x-w.x,dy=y-w.y
    return Math.min(w.hl-Math.abs(dx*w.c+dy*w.s),w.hw-Math.abs(-dx*w.s+dy*w.c))
  }
  const rows=[],v=new V(),oldQ=bones.map(()=>new Q())
  let prev,velocity,omega,oldFeet,oldPos,oldRot,oldXY,oldP
  for(let i=0;i<count;i++){
    CB.hp=hp
    if(!wall){
      keys.KeyA=i%110<48;keys.KeyD=i%110>=55&&i%110<103
      keys.KeyS=i%150<32;keys.KeyW=i%150>=86&&i%150<114
      if(i%83===38)d.cbPress('dodge')
    }
    contacts=clip=null
    d.frame(1,1/hz)
    if(!r.on||!clip||CB.dead||!m.g.visible)throw Error([sp,i,c.st,clip,CB.dead].join('/'))
    m.g.updateMatrixWorld(true)
    const pos=root.getWorldPosition(new V()),rot=root.getWorldQuaternion(new Q()).normalize()
    const row={i:i+1+(wall?0:count),scene:wall?'牆':'移',state:c.st,clip,clock,weight,
      move:['wind','strike','recover','stuck','pull'].includes(c.st)?c.mv:'',
      swim:P.swim,guard:!!CB.guard,dodge:!!CB.dodge,hero:0,floor:0,wall:0,
      roll:Math.abs(Math.asin(Math.min(1,Math.abs(new V(1,0,0).applyQuaternion(
        bones.find(b=>b.name==='hips').getWorldQuaternion(new Q())).y))))*180/Math.PI}
    row.switch=!!prev&&(prev.state!==row.state||prev.clip!==clip)
    if(prev){
      row.from=prev.state+'/'+prev.clip
      row.travel=Math.hypot(P.X-oldP.x,P.Y-oldP.y)
      row.speed=Math.hypot(m.X-oldXY.x,m.Y-oldXY.y)*hz
      const vel=pos.clone().sub(oldPos).multiplyScalar(hz)
      const q=rot.clone().multiply(oldRot.invert()).normalize()
      const w=new V(q.x,q.y,q.z)
      w.setLength(2*Math.atan2(w.length(),Math.abs(q.w))*hz*Math.sign(q.w||1))
      if(velocity){
        row.acc=vel.distanceTo(velocity)*hz
        row.turn=w.distanceTo(omega)*hz
      }
      velocity=vel;omega=w
      row.spin=0
    }
    bones.forEach((b,j)=>{
      const q=b.quaternion.clone().normalize()
      const spin=q.angleTo(oldQ[j])*hz
      if(prev&&spin>row.spin){row.spin=spin;row.bone=b.name}
      oldQ[j].copy(q)
    })
    row.x=m.X;row.y=m.Y;row.head=m.head;row.distance=Math.hypot(m.X-P.X,m.Y-P.Y)
    const near=walls.filter(w=>inside(w,m.X,m.Y)>-4)
    row.near=!!near.length
    const ground=r.ha||((x,z)=>d.walkTop(x+600,550-z,m.y+.6))
    for(const s of vertices){
      r.vertex(s,v)
      const X=v.x+600,Y=550-v.z
      const dx=X-P.X,dz=Y-P.Y,dy=Math.max(P.y+.35-v.y,0,v.y-P.y-1.35)
      const dd=dx*dx+dy*dy+dz*dz
      if(dd<.35*.35){
        const depth=.35-Math.sqrt(dd)
        if(depth>row.hero){row.hero=depth;row.heroBone=s.part}
      }
      const deep=ground(v.x,v.z)-v.y
      if(deep>row.floor){row.floor=deep;row.floorBone=s.part}
      for(const w of near){
        const hit=Math.min(inside(w,X,Y),v.y-w.low,w.top-v.y)
        if(hit>row.wall){row.wall=hit;row.wallBone=s.part}
      }
    }
    const feet=r.feet.map((f,j)=>{
      const p=new V()
      let gap=Infinity
      for(const s of f.probes){
        r.vertex(s,v);p.add(v);gap=Math.min(gap,v.y-ground(v.x,v.z))
      }
      return {p:p.divideScalar(f.probes.length),gap,name:f.name,locked:contacts?.[j].locked}
    })
    const low=Math.min(...feet.map(f=>f.gap))
    const air=r.mode==='pn'&&r.pn.time>0&&!r.pn.landed
    const footRatios=[]
    feet.forEach((f,j)=>{
      f.load=f.locked??(!air&&f.gap-low<=.02)
      if(!f.load)return
      row.sink=Math.max(row.sink||0,-f.gap)
      row.float=Math.max(row.float||0,f.gap)
      if(!oldFeet?.[j].load)return
      const delta=f.p.clone().sub(oldFeet[j].p)
      const slip=Math.hypot(delta.x,delta.z)*hz
      if(row.slip===undefined||slip>row.slip){row.slip=slip;row.foot=f.name}
      if(row.speed>.3)footRatios.push(1-(delta.x*(m.X-oldXY.x)-delta.z*(m.Y-oldXY.y))*hz**2/row.speed**2)
    })
    if(contacts&&clips[clip]&&prev?.clip===clip&&weight>.999&&prev.weight>.999&&row.speed>.3){
      const a=clips[clip]
      row.rate=((clock-prev.clock+a.duration)%a.duration)*hz
      row.ratio=row.rate*a.speed/row.speed
      row.error=Math.abs(row.ratio-1)
      if(footRatios.length){
        row.step=footRatios.reduce((a,b)=>a+b)/footRatios.length
        row.stepError=Math.abs(row.step-1)
      }
    }
    for(const [k,x] of Object.entries(row))if(typeof x==='number'&&!Number.isFinite(x))throw Error(k)
    rows.push(row);prev=row;oldFeet=feet;oldPos=pos;oldRot=rot
    oldXY={x:m.X,y:m.Y};oldP={x:P.X,y:P.Y}
  }
  return {sp,wall,start,rows,stats:CB.stats,vertices:vertices.length,moves}
}"""


def battle(browser, url, sp, wall, count):
    page = browser.new_page(viewport={"width": 640, "height": 360})
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.add_init_script("""window.qaSeed=1215
      Math.random=()=>((qaSeed=(Math.imul(1664525,qaSeed)+1013904223)>>>0)/4294967296)""")
    files = scripts()
    for src in files:
        page.route(src, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
    page.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    try:
        page.goto(url, wait_until='domcontentloaded')
        page.wait_for_function("""() => {
          const d=window.__dbg
          if(!d)return false
          d.manual(true)
          return d.heroActs?.Idle && d.creaturesReady && d.sceneryReady
        }""", polling=100, timeout=120000)
        result = page.evaluate(TEST, dict(sp=sp, wall=wall, count=count))
        if errors:
            raise RuntimeError(errors)
        rows = result['rows']
        print(sp, wall, result["start"], result['stats'], sum(r['guard'] for r in rows), sum(r['dodge'] for r in rows),
              sorted(set(r['clip'] for r in rows)), flush=True)
        return result
    finally:
        page.close()


def measure(count):
    results = []
    handler = partial(Local, directory=str(ROOT))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader'])
        url = f'http://127.0.0.1:{server.server_port}/map/index.html?go&q=low'
        for sp in NAMES:
            for wall in (True, False):
                results.append(battle(browser, url, sp, wall, count))
        browser.close()
        server.shutdown()
    return results


METRICS = dict(slip='滑速 m/s', sink='陷地 m', float='浮空 m', acc='根加速度 m/s²',
               turn='根角加速度 rad/s²', spin='骨角速度 rad/s', hero='入主角 m',
               floor='入地 m', wall='入牆 m', error='標定比絕對誤差', stepError='實測比絕對誤差')
DEPTH = ('hero', 'floor', 'wall')
CAUSE = dict(slip='鎖足跨格追不上位移或轉身', sink='足底高度未跟上地表',
             float='根高或落地時點與接觸不合', acc='急停、碰撞推離或高度補正',
             turn='轉向或坡面法線突變', spin='反解翻折或取樣跨幅過大',
             hero='肢體伸出身體碰撞範圍', floor='局部低點未納入足底補正',
             wall='身體碰撞未涵蓋外伸部位', error='相位推進與碰撞後位移不符',
             stepError='轉向、足鎖或擺腿相位與位移不合')


def peak(rows, key):
    return max((r for r in rows if key in r), key=lambda r: r[key], default=None)


def summary(rows, key):
    values = sorted(r[key] for r in rows if key in r)
    if not values:
        return '—'
    result = f'{values[math.ceil(.95*len(values))-1]:.4f} / {values[-1]:.4f}'
    return result + (f'（{sum(x > 0 for x in values)} 格）' if key in DEPTH else '')


def gait(rows):
    def mid(key):
        values = [r[key] for r in rows if key in r]
        return f'{median(values):.3f}×{len(values)}格' if values else '—'
    return ' / '.join(mid(k) for k in ('rate', 'ratio', 'step'))


def report(data):
    rev = subprocess.check_output(['git', 'rev-parse', '--short', 'HEAD'], cwd=ROOT, text=True).strip()
    lines = ['# 正式地圖四足實戰量測', '', f'執行時 HEAD `{rev}`，以工作樹實際檔案為準。'
             '本次灰狼全場峰值是各項上限，超過即列異常。P95 看持續性，穿入格數另列。'
             '達到灰狼水準仍可能穿模。', '']

    def table(header):
        lines.extend(['', header, '|'.join(['---'] * len(header.split('|')))])

    def emit(*cells):
        lines.append(' | '.join(map(str, cells)))

    groups, by_sp = {}, {}
    table('物種 | 情境 | 格號 | 頂點/格 | 格擋格 | 擋住/破防次 | 閃避格 | 主角路程 m | 近牆格 | 強制首輪')
    for run in data:
        rows, sp, stats = run['rows'], run['sp'], run['stats']
        travel = sum(r.get('travel', 0) for r in rows)
        if run['wall'] and not any(r['near'] and r['guard'] for r in rows):
            raise ValueError(f'{sp} 沒有近牆防守')
        blocks = stats['blocked'] + stats['broken']
        dodge = sum(r['dodge'] for r in rows)
        if len(rows) < 300 or (not blocks if run['wall'] else not dodge or travel < 1):
            raise ValueError(f'{sp} {rows[0]["scene"]} 取樣或實戰事件不足，請核對出生點及選招')
        emit(NAMES[sp], rows[0]['scene'], f"{rows[0]['i']}–{rows[-1]['i']}", run['vertices'],
             sum(r['guard'] for r in rows), f"{stats['blocked']}/{stats['broken']}", dodge,
             round(travel, 2), sum(r['near'] for r in rows), ' → '.join(run['moves'][::1 if run['wall'] else -1]))
        for r in rows:
            by_sp.setdefault(sp, []).append(r)
            groups.setdefault((sp, r['state'], r['clip']), []).append(r)

    lines.extend(['', '## 各項 P95 / 峰值（穿入格數）'])
    table('量測 | 灰狼 | 野豬 | 夜鉤猞')
    for k, label in METRICS.items():
        if any(peak(by_sp[s], k) is None for s in NAMES):
            raise ValueError(f'{label} 缺少有效樣本')
        emit(label, *(summary(by_sp[s], k) for s in NAMES))
    emit('倍率 / 標定比 / 實測比（中位數×樣本數）', *(gait(by_sp[s]) for s in NAMES))
    lines.extend(['', '## 各物種穿入最深的一格'])
    table('物種 | 項目 | 格號 | 狀態 | 片段 | 深度 m | 主要權重骨')
    for sp, rows in by_sp.items():
        for k in DEPTH:
            a = peak(rows, k)
            if a[k] > 0:
                emit(NAMES[sp], METRICS[k], a['i'], a['state'], a['clip'], round(a[k], 5), a[k+'Bone'])

    lines.extend(['', '## 超過灰狼的狀態與片段', '',
                  '每組每項列最差一格。原因為待驗證假設，轉場欄只在該格切換時標前一狀態。'])
    table('物種 | 狀態 / 主片段 | 招式 | 項目 | 峰值 | 格號 | 部位 | 轉場自 | 推定')
    for (sp, state, clip), rows in groups.items():
        for k, label in METRICS.items():
            a, ref = peak(rows, k), peak(by_sp['wolf'], k)
            if not a or not ref or a[k] <= ref[k]:
                continue
            part = a.get({'spin': 'bone', 'slip': 'foot'}.get(k, k+'Bone'), '—')
            emit(NAMES[sp], state+' / '+clip, a['move'] or '—', label, f'{a[k]:.5f}', a['i'],
                 part, a['from'] if a['switch'] else '—', ('檢查混合起點，' if a['switch'] else '')+CAUSE[k])

    lines.extend(['', '## 切換當格及下一格的最大跳動', '', '二階差分會帶入前兩格，兩場之間不做差分。'])
    table('物種 | 項目 | 格號 | 峰值 | 切換前 | 切換至 | 相隔格 | 骨')
    for run in data:
        rows = run['rows']
        events = [(b if b['switch'] else a, b)
                  for i, a in enumerate(rows) if a['switch'] for b in rows[i:i+2]]
        for k in ('acc', 'turn', 'spin'):
            a, b = max(events, key=lambda pair: pair[1].get(k, -1))
            emit(NAMES[run['sp']], METRICS[k], b['i'], round(b[k], 3), a['from'],
                 a['state']+'/'+a['clip'], b['i']-a['i'], b.get('bone', '—') if k == 'spin' else '—')

    lines.extend(['', '## 分組峰值', '', '深度後括號為穿入格數。末欄為中位數×樣本格數。'])
    table('物種 | 狀態 | 主片段 | 格 | 滑速 | 陷地 | 浮空 | 根加速度 | 根角加速度 | 骨角速度 | 主角 | 地 | 牆 | 倍率 / 標定比 / 實測比')
    for (sp, state, clip), rows in sorted(groups.items()):
        vals = []
        for k in list(METRICS)[:9]:
            a = peak(rows, k)
            val = f'{a[k]:.3f}' if a else '—'
            if k in DEPTH:
                val += f" ({sum(r[k] > 0 for r in rows)})"
            vals.append(val)
        emit(NAMES[sp], state, clip, len(rows), *vals, gait(rows))
    return '\n'.join(lines)+'\n'


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--frames', type=int, default=450, help='每場格數，至少 300')
    parser.add_argument('--json', type=Path, help='保留逐格量測')
    parser.add_argument('--out', type=Path, default=REPORT, help='報告路徑')
    args = parser.parse_args()
    if args.frames < 300:
        parser.error('每場至少 300 格')
    runs = measure(args.frames)
    if args.json:
        args.json.write_text(json.dumps(runs, ensure_ascii=False), encoding='utf8')
    notes = REPORT.read_text(encoding='utf8').split('<!-- notes -->')[-1]
    args.out.write_text(report(runs)+'\n<!-- notes -->'+notes, encoding='utf8')
