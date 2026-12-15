# 主角 Meshy 片段切段：從 hero_meshy_all.json（g2c.py 轉出的 42 段，Meshy 1 m 尺度）切出遊戲用的招式段
# 用法：python3 seg.py 來源.json 輸出.json
# - 只留髖部位置與各骨旋轉（其他骨頭的位置軌是 1 m 尺度，會把創角身體縮小，丟掉，用身體自己的靜止長度）
# - 髖部水平：扣掉段首位置與首尾淨位移（段首段尾都回到角色原點，接下一段不跳），保留中間的晃動；位移交給遊戲的 step
# - 髖部高度：原值（Meshy 尺度），遊戲載入時乘「身體髖高 ÷ 0.4316」
# - 每段要有自己的 uuid：three.js 的 mixer 用 uuid 快取動作，沒有 uuid 會全部拿到同一個動作
# - 30 fps 重新取樣，旋轉用球面插值
import json, sys, math
SRC, OUT = sys.argv[1], sys.argv[2]
J = json.load(open(SRC))
FPS = 30
# 名稱: (來源片段, 起, 迄, 命中點=段內秒數)；命中點由右手速度峰值量出（pre.js）
SEGS = {
 # 甲：三連擊原片切三段（命中 0.75、1.50、2.22）
 'MH_A1': ('H_Triple_Combo_Attack', 0.53, 1.03),
 'MH_A2': ('H_Triple_Combo_Attack', 1.30, 1.78),
 'MH_A3': ('H_Triple_Combo_Attack', 1.92, 2.65),
 # 乙：武器連擊 2 切三段（命中 1.10、1.97、3.00）
 'MH_B1': ('H_Weapon_Combo_2', 0.88, 1.38),
 'MH_B2': ('H_Weapon_Combo_2', 1.77, 2.25),
 'MH_B3': ('H_Weapon_Combo_2', 2.70, 3.43),
 # 丙：右手揮斬＋左斬＋蓄力上斬（命中 0.50、0.75、1.02）
 'MH_C1': ('H_Right_Hand_Sword_Slash', 0.28, 0.78),
 'MH_C2': ('H_Left_Slash', 0.55, 1.03),
 'MH_C3': ('H_Charged_Upward_Slash', 0.72, 1.45),
 # 蓄力重劈：蓄力斬（命中 1.15）
 'MH_HV': ('H_Charged_Slash', 0.55, 1.68),
 # 踢擊：腿最高在 0.84（右手速度峰值 0.57 不準，看畫面定）
 'MH_KICK': ('H_Simple_Kick', 0.45, 1.30),
 # 戰鬥待機（取代舊 Sword_Idle）
 'MH_IDLE': ('H_Combat_Stance', 0.0, 1.6667),
 # 第二輪（12-14 晚）：待機、閃避、格擋、受擊、死亡；看 studio 側面總覽選段
 'MH_IDLE0': ('H_Idle_11', 0.0, 1.8667),            # 平常待機（取代 Idle）
 'MH_ROLL': ('H_Roll_Dodge_3', 0.10, 1.25),          # 前滾翻（取代 Dodge_Forward）；Roll_Dodge 是空翻，不用
 'MH_STEP': ('H_Stand_Dodge', 0.12, 0.80),           # 原地側閃（取代 Dodge_Left/Right）；只取傾身到回正（0.3 秒播完約 1.9 倍，原 0.10–1.00 要 2.55 倍）
 'MH_BACK': ('H_Sword_Parry_Backward_2', 0.0, 0.5333), # 持劍後跳（取代 Dodge_Backward）
 'MH_BLOCK': ('H_Sword_Parry', 0.0, 1.8333),         # 舉劍格擋（取代 Sword_Block，上半身拿去做 U_Block）
 'MH_BLOCKHIT': ('H_Sword_Parry_Backward', 0.0, 1.3333), # 格擋受擊（取代 Sword_BlockHit）
 'MH_HITL': ('H_Hit_Reaction_1', 0.0, 1.2),          # 輕受擊（取代 Hit_Light）
 'MH_HITH': ('H_Hit_Reaction', 0.0, 1.6333),         # 重受擊（取代 Hit_Heavy）
 'MH_DEAD': ('H_Dead', 0.0, 2.9667),                 # 倒地（取代 Death_A）
 # 第三輪：衝刺躍斬、翻身斬、突進刺（反擊同片段）
 'MH_JUMP': ('H_Sword_Judgment', 0.65, 1.70),        # 跳起下劈，落地劈在 1.10
 'MH_TURN': ('H_Left_Slash', 0.55, 1.10),            # 橫斬，劍過正前方 0.75
 'MH_THRUST': ('H_Thrust_Slash', 0.40, 1.05),        # 前刺，手臂最直 0.70
 'MH_SPIN': ('H_Reaping_Swing', 3.20, 4.10),         # 大橫掃，劍過正前方約 3.55（迴旋斬；整圈旋轉仍由遊戲 spin 做）
 # 第四輪：移動（原地循環；遊戲依實際速度調播放倍率，倍率＝速度 ÷ 踩地腳往後的速度，量測見 README）
 'MH_RUN': ('H_Running', 0.0, 0.6333),               # 踩地腳 1 倍速 4.08 m/s（T3）
 'MH_WALK': ('H_Walking', 0.0, 1.0333),              # 踩地腳 1 倍速 1.21 m/s（T3）
 # 第五輪：普通跳躍三段（Astra T10 map/dev/out/hero_jump_plan.json）。H_Basic_Jump 原片髖會被抬到 0.96，先扣掉離地拋物線，跳的高度交給遊戲物理
 'MH_JUMP_START': ('H_Basic_Jump', 1.5667, 1.9333),   # 原片 47–58 格
 'MH_JUMP_AIR': ('H_Basic_Jump', 1.9333, 2.3667),     # 58–71 格，頂點 61
 'MH_JUMP_LAND': ('H_Basic_Jump', 2.3667, 3.5),       # 71–105 格，壓到最低 74
}
# T31 單獨輸出兩招，原檔可用同名片段字典。歷史模式明確使用已切出的樣本。
if '--skills' in sys.argv:
    SEGS = {new: SEGS[old] for new, old in [('MH_JUDGE','MH_JUMP'), ('MH_REAP','MH_SPIN')]}
    if '--archive' in sys.argv:
        SEGS = {'MH_JUDGE': ('MH_JUMP',0,31/FPS), 'MH_REAP': ('MH_SPIN',0,27/FPS)}
# T82：python3 dev/assets_src/hero_meshy/seg.py 原片.json c/hero_meshy.json --draw
# 只合併這兩段，保留現有 QA 校正。原片 24 格握柄，54 格手已離開背後。
draw = '--draw' in sys.argv
if draw:
    src = 'H_Draw_and_Shoot_from_Back'
    SEGS = {'MH_DRAW': (src, 0, 54/FPS), 'MH_SHEATHE': (src, 54/FPS, 0)}
def sample_vec(t, times, vals, n):
    if t <= times[0]: return vals[0:n]
    if t >= times[-1]: return vals[(len(times)-1)*n:len(times)*n]
    lo, hi = 0, len(times)-1
    while hi-lo > 1:
        m = (lo+hi)//2
        if times[m] <= t: lo = m
        else: hi = m
    u = (t-times[lo])/(times[hi]-times[lo])
    a, b = vals[lo*n:lo*n+n], vals[hi*n:hi*n+n]
    if n == 4:
        d = sum(x*y for x, y in zip(a, b))
        if d < 0: b = [-x for x in b]; d = -d
        if d > .9995: r = [x+(y-x)*u for x, y in zip(a, b)]
        else:
            th = math.acos(d); s = math.sin(th)
            wa, wb = math.sin((1-u)*th)/s, math.sin(u*th)/s
            r = [wa*x+wb*y for x, y in zip(a, b)]
        l = math.sqrt(sum(x*x for x in r)); return [x/l for x in r]
    return [x+(y-x)*u for x, y in zip(a, b)]
# T10 扣高：第 51–71 格（30 fps）髖 Y 減 4×0.59445×u×(1−u)，u=(i−51)/20，保留站姿與屈伸
if 'H_Basic_Jump' in J:
    for t in J['H_Basic_Jump']['tracks']:
        if t['name'].endswith('Hips.position'):
            for k, tt in enumerate(t['times']):
                i = round(tt*30)
                if abs(tt*30-i) < 0.02 and 51 <= i <= 71:
                    u = (i-51)/20; t['values'][k*3+1] -= 4*0.59445*u*(1-u)
out = json.load(open(OUT)) if draw else {}
for name, (src, t0, t1) in SEGS.items():
    c = J[src]; N = round(abs(t1-t0)*FPS); tr = []
    for t in c['tracks']:
        if draw and t['name'] not in ('mixamorigRight'+bone+'.quaternion' for bone in ('Shoulder','Arm','ForeArm','Hand')): continue
        isq = t['name'].endswith('.quaternion')
        if not isq and not t['name'].endswith('Hips.position'): continue
        n = 4 if isq else 3; vals = []
        for i in range(N+1):
            vals += sample_vec(t0+(t1-t0)*i/N, t['times'], t['values'], n)
        if not isq:
            x0, z0 = vals[0], vals[2]; x1, z1 = vals[N*3], vals[N*3+2]
            for i in range(N+1):
                u = i/N
                vals[i*3] -= x0+(x1-x0)*u; vals[i*3+2] -= z0+(z1-z0)*u
        times = [round(i/FPS, 4) for i in range(N+1)]
        if max(abs(v-vals[i % n]) for i, v in enumerate(vals)) < 2e-4: times, vals = [0], vals[:n]   # 整段不動的骨頭只存一格
        tr.append({'name': t['name'], 'type': t['type'], 'times': times, 'values': [round(v, 4) for v in vals]})
    if draw:
        assert len(tr) == 4
    out[name] = {'name': name, 'uuid': 'mh-'+name, 'duration': round(N/FPS, 4), 'tracks': tr, 'blendMode': 2500}
json.dump(out, open(OUT, 'w'), separators=(',', ':'))
print(len(out), 'segments')
