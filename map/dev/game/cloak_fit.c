// 狼皮披肩的局部碰撞。所有長度以公尺表示，工作區由所有角色輪流使用。
typedef struct {
  float x, y, z;
} V;
typedef unsigned short U;
#define N 3469
#define B 20000
#define F 30000
#define W 100
#define MAX 500000
#define HIT 96
#define API(name) __attribute__((export_name(#name)))
static V body[B], cloak[N], out[N];
static U faces[F * 3];
static unsigned char inner[N];
typedef struct {
  float x, y, z, a, b, c, d, e, f;
  int sign;
} Tri;
static Tri proj[F];
static float front[W * W], back[W * W];
static int heads[W * W], next[MAX], which[MAX], start[W * W], end[W * W], list[MAX];
static float ox, oy, minX, minY, maxX, maxY;
static inline float sq(float x) { return x * x; }
static inline float ab(float x) { return __builtin_fabsf(x); }
static inline float len(V v) { return sq(v.x) + sq(v.y) + sq(v.z); }
static inline V sub(V a, V b) { return (V){a.x - b.x, a.y - b.y, a.z - b.z}; }
static inline V add(V a, V b) { return (V){a.x + b.x, a.y + b.y, a.z + b.z}; }
static inline V mul(V a, float f) { return (V){a.x * f, a.y * f, a.z * f}; }
static inline float lo(float a, float b) { return a < b ? a : b; }
static inline float hi(float a, float b) { return a > b ? a : b; }
static inline int col(float x) { return (int)((x - ox) * 120 + W / 2); }
static inline int row(float y) { return (int)((y - oy) * 120 + W / 2); }
// 將投影三角形分箱，只對落在同一格的三角形做射線測試。
static int build(int nf) {
  for (int i = 0; i < W * W; i++) {
    heads[i] = 0;
    front[i] = -1e5f;
    back[i] = 1e5f;
  }
  int n = 1;
  for (int i = 0; i < nf; i++) {
    V p = body[faces[3 * i]], q = body[faces[3 * i + 1]], r = body[faces[3 * i + 2]];
    if (lo(p.y, lo(q.y, r.y)) > maxY || hi(p.y, hi(q.y, r.y)) < minY || lo(p.x, lo(q.x, r.x)) > maxX ||
        hi(p.x, hi(q.x, r.x)) < minX)
      continue;
    int x = col(lo(p.x, lo(q.x, r.x))), y = row(lo(p.y, lo(q.y, r.y))), u = col(hi(p.x, hi(q.x, r.x))),
        v = row(hi(p.y, hi(q.y, r.y)));
    if (x >= W || u < 0 || y >= W || v < 0)
      continue;
    V a = sub(q, p), b = sub(r, p);
    float d = a.x * b.y - a.y * b.x;
    if (ab(d) < 1e-13f)
      continue;
    proj[i] = (Tri){p.x, p.y, p.z, b.y / d, -b.x / d, -a.y / d, a.x / d, a.z, b.z, d > 0 ? 1 : -1};
    float near = hi(p.z, hi(q.z, r.z)), far = lo(p.z, lo(q.z, r.z));
    for (int j = y < 0 ? 0 : y; j <= v && j < W; j++)
      for (int k = x < 0 ? 0 : x; k <= u && k < W; k++) {
        if (n == MAX)
          return 0;
        int cell = j * W + k;
        front[cell] = hi(front[cell], near);
        back[cell] = lo(back[cell], far);
        next[n] = heads[cell];
        which[n] = i;
        heads[cell] = n++;
      }
  }
  int count = 0;
  for (int i = 0; i < W * W; i++) {
    start[i] = count;
    for (int k = heads[i]; k; k = next[k])
      list[count++] = which[k];
    end[i] = count;
  }
  return 1;
}
// 由正 Z 向負 Z 掃描，重疊的手臂與軀幹取聯集。
static float z[HIT];
static int sign[HIT], count, unbalanced;
static inline int ray(float x, float y, float h) {
  int a = col(x), b = row(y), inside = 0, n = 0;
  if ((unsigned)a < W && (unsigned)b < W)
    for (int t = start[b * W + a]; t < end[b * W + a]; t++) {
      Tri *p = proj + list[t];
      float dx = x - p->x, dy = y - p->y;
      float u = p->a * dx + p->b * dy;
      if (u < 0 || u > 1)
        continue;
      float v = p->c * dx + p->d * dy;
      if (v < 0 || u + v > 1)
        continue;
      float f = p->z + p->e * u + p->f * v;
      if (f > h)
        inside += p->sign;
      if (n < HIT) {
        z[n] = f;
        sign[n++] = p->sign;
      }
    }
  count = n;
  int total = 0;
  for (int i = 0; i < n; i++)
    total += sign[i];
  unbalanced = total;
  return inside || total;
}
// 以身體的實際三角面建立深度列，僅快取查過的列。
#define G 160
#define R .005f
#define K 16
static struct Column {
  int n;
  float hit[K];
} grid[G * G];
// 當前幀的快取與前幀分離，不把上一名角色的表面帶到下一名。
static unsigned stamp[G * G], frame;
static struct Column *column(int x, int y) {
  if ((unsigned)x >= G || (unsigned)y >= G)
    return 0;
  int i = x + y * G;
  struct Column *c = grid + i;
  if (stamp[i] == frame)
    return c;
  stamp[i] = frame;
  ray((x - G / 2) * R + ox, (y - G / 2) * R + oy, 0);
  c->n = 0;
  if (unbalanced)
    return c;
  for (int j = 0; j < count && c->n < K; j++) {
    int sum = 0;
    float f = z[j] + sign[j] * .003f;
    for (int k = 0; k < count; k++)
      if (z[k] > f)
        sum += sign[k];
    if (!sum)
      c->hit[c->n++] = z[j] + .003f * sign[j];
  }
  return c;
}
// 在鄰近深度列找外表面，避免選到胸背與手臂交疊的內側面。
static V nearby(V p) {
  int x = (int)((p.x - ox) / R + G / 2 + .5f), y = (int)((p.y - oy) / R + G / 2 + .5f);
  float best = 1;
  V win = {0, 0, 0};
  for (int r = 0; r < 34 && sq(R * (r - .8f)) < best; r = r ? r + r / 2 + 1 : 1) {
    for (int a = -r; a <= r; a += r ? r : 1)
      for (int b = -r; b <= r; b += r ? r : 1) {
        if (r && !(a || b))
          continue;
        struct Column *c = column(x + a, y + b);
        if (!c)
          continue;
        float dx = (x + a - G / 2) * R + ox - p.x, dy = (y + b - G / 2) * R + oy - p.y;
        float d = sq(dx) + sq(dy);
        for (int j = 0; j < c->n; j++) {
          float dz = c->hit[j] - p.z, dist = d + dz * dz;
          if (dist < best) {
            best = dist;
            win = (V){dx, dy, dz};
          }
        }
      }
  }
  return win;
}
#define NF 3320
static U clothFaces[NF * 3];
static float limit[NF * 3];
static unsigned char dirty[N];
static U edgeA[NF * 3], edgeB[NF * 3];
static int ne;
static int links[N], link[NF * 3];
API(init) void init(void) {
  // 共邊只處理一次。重複處理會讓內邊比邊界更硬。
  ne = 0;
  for (int i = 0; i < N; i++)
    links[i] = -1;
  for (int k = 0; k < NF * 3; k++) {
    U i = clothFaces[k], j = clothFaces[k % 3 == 2 ? k - 2 : k + 1];
    if (i > j) {
      U swap = i;
      i = j;
      j = swap;
    }
    int h = links[i];
    while (h >= 0 && edgeB[h] != j)
      h = link[h];
    if (h >= 0)
      continue;
    edgeA[ne] = i;
    edgeB[ne] = j;
    link[ne] = links[i];
    links[i] = ne;
    float r = __builtin_sqrtf(len(sub(cloak[i], cloak[j])));
    limit[ne++] = sq(lo(r * 1.12f + .0008f, r + .00485f));
  }
}
// 以最近的真實面法線處理投影輪廓附近的接觸。只查碰撞點周圍的小區域。
// 若表面仍在另一肢體內，改由外層深度列尋找出口。
static inline float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline V segment(V d, V t) { return sub(d, mul(t, lo(1.f, hi(0.f, dot(d, t) / hi(len(t), 1e-18f))))); }
static inline V nearest(V p, int face) {
  U *tri = faces + face * 3;
  V u = body[tri[0]], a = sub(body[tri[1]], u), b = sub(body[tri[2]], u);
  V d = sub(p, u);
  float e = len(a), f = dot(a, b), g = len(b), k = dot(d, a), l = dot(d, b), s = e * g - f * f;
  float r = g * k - f * l, t = e * l - f * k;
  if (r >= 0 && t >= 0 && r + t <= s && s > 1e-18f)
    return sub(add(mul(a, r / s), mul(b, t / s)), d);
  V x = segment(d, a), y = segment(d, b), z = segment(sub(d, a), sub(b, a));
  if (len(y) < len(x))
    x = y;
  return mul(len(z) < len(x) ? z : x, -1.f);
}
static unsigned seen[F], serial;
static V surface(V p, int rad) {
  int x = col(p.x), y = row(p.y);
  V best = {1, 1, 1};
  if (!++serial) {
    for (int i = 0; i < F; i++)
      seen[i] = 0;
    ++serial;
  }
  for (int j = y - rad; j <= y + rad; j++)
    for (int k = x - rad; k <= x + rad; k++) {
      if ((unsigned)k >= W || (unsigned)j >= W)
        continue;
      int cell = j * W + k;
      for (int t = start[cell]; t < end[cell]; t++) {
        int idx = list[t];
        if (seen[idx] == serial)
          continue;
        seen[idx] = serial;
        V d = nearest(p, idx);
        if (len(d) < len(best))
          best = d;
      }
    }
  return best;
}
static V contact(V p, int lining) {
  if (!lining) {
    int x = col(p.x), y = row(p.y), cell = y * W + x;
    if ((unsigned)x >= W || (unsigned)y >= W || p.z > front[cell] || p.z < back[cell])
      return (V){0, 0, 0};
  }
  int in = ray(p.x, p.y, p.z);
  if (!in) {
    if (!lining)
      return (V){0, 0, 0};
    for (int i = 0; i < count; i++)
      if (ab(z[i] - p.z) < .022f)
        return (V){0, 0, 0};
    V f = nearby(p);
    float d = __builtin_sqrtf(len(f));
    if (d > .018f) {
      f = surface(p, 4);
      d = __builtin_sqrtf(len(f));
      if (d > .021f && d < .24f)
        return mul(f, 1.f - .017f / d);
    }
    return (V){0, 0, 0};
  }
  V f = surface(p, 1);
  float d = __builtin_sqrtf(len(f));
  if (d < .00015f)
    return (V){0, 0, 0};
  if (d < .012f) {
    V push = mul(f, 1.f + .00135f / d);
    V q = add(p, push);
    if (!ray(q.x, q.y, q.z))
      return push;
  }
  f = nearby(p);
  d = __builtin_sqrtf(len(f));
  return d < .0001f ? (V){0, 0, 0} : mul(f, lo(1.02f, .023f / d));
}
// 手臂掃過肩線時，相鄰點的最近出口可能剛好相反。將殘餘位移攤開至局部披片，
// 避免單點每次剛推出去便被兩側的邊長約束拉回。
static void spread(int id, V f, int iter, float radius) {
  V center = cloak[id];
  float r = 1 / (radius * radius);
  for (int j = 0; j < N; j++) {
    float t = 1 - len(sub(cloak[j], center)) * r;
    if (t <= 0)
      continue;
    out[j] = add(out[j], mul(f, t * t * (3 - 2 * t)));
    dirty[j] = iter + 2;
  }
}
// 兩端各在上臂一側時，嘗試平移整塊。選能讓同一片上的點一起離開、代價最小的方向。
static V escape(int id, V hit) {
  V center = out[id], best = hit;
  int ids[24], n = 0;
  for (int i = 0; i < N && n < 24; i++)
    if (len(sub(out[i], center)) < sq(.021f))
      ids[n++] = i;
  float score = 1e6f;
  for (int l = 1; l <= 3; l++) {
    for (int x = -1; x <= 1; x++)
      for (int y = -1; y <= 1; y++)
        for (int z = -1; z <= 1; z++) {
          if (!x && !y && !z)
            continue;
          V d = {x, y, z};
          d = mul(d, .012f * l / __builtin_sqrtf(len(d)));
          V p = add(center, d);
          if (ray(p.x, p.y, p.z))
            continue;
          float cost = l * .25f - dot(d, hit) * 180;
          for (int j = 0; j < n && cost < score; j++) {
            V q = add(out[ids[j]], d);
            cost += ray(q.x, q.y, q.z);
          }
          if (cost < score) {
            score = cost;
            best = d;
          }
        }
    if (score < l * .25f + .1f)
      break;
  }
  return best;
}
API(solve) int solve(int nf, float amount) {
  minX = minY = 1e6f;
  maxX = maxY = -1e6f;
  for (int i = 0; i < N; i++) {
    out[i] = cloak[i];
    minX = lo(cloak[i].x, minX);
    maxX = hi(cloak[i].x, maxX);
    minY = lo(cloak[i].y, minY);
    maxY = hi(cloak[i].y, maxY);
    dirty[i] = 1;
  }
  ox = (maxX + minX) * .5f;
  oy = (maxY + minY) * .5f;
  minX -= .047f;
  minY -= .047f;
  maxX += .047f;
  maxY += .047f;
  if (!build(nf))
    return 0;
  frame++;
  // 越接近已驗過的姿勢，修正越輕。進入一般插值區後必須足量解碰撞。
  amount = lo(1.f, amount * 8);
  // 對上輪有位移的區域再作投影，交錯限制邊長。
  // 一般幀提早收斂即跳出。先小幅修正，第四輪後才處理卡在肢體兩側的局部披片，
  // 最後八輪只做局部接觸和邊長約束，避免整片平移後來不及鬆弛。
  for (int iter = 0; iter < 18; iter++) {
    int again = 0;
    int worst = -1, loose = -1;
    V hit = {0}, gap = {0};
    for (int i = 0; i < N; i++)
      if (dirty[i] > iter) {
        V f = contact(out[i], inner[i]);
        if (iter >= 3 && len(f) > sq(.0015f)) {
          if (inner[i] && !ray(out[i].x, out[i].y, out[i].z)) {
            if (len(f) > len(gap)) {
              gap = f;
              loose = i;
            }
          } else if (len(f) > len(hit)) {
            hit = f;
            worst = i;
          }
        }
        if (len(f) > 0) {
          out[i] = add(out[i], mul(f, amount));
          dirty[i] = iter + 2;
          again = 1;
        }
      }
    for (int k = 0; k < NF * 3; k += 3) {
      int a = clothFaces[k], b = clothFaces[k + 1], c = clothFaces[k + 2];
      if (dirty[a] <= iter && dirty[b] <= iter && dirty[c] <= iter)
        continue;
      V p = mul(add(add(out[a], out[b]), out[c]), 1.f / 3);
      V f = contact(p, 0);
      if (len(f) > 0)
        for (int j = k; j < k + 3; j++) {
          int id = clothFaces[j];
          out[id] = add(out[id], mul(f, amount * .85f));
          dirty[id] = iter + 2;
          again = 1;
        }
    }
    for (int k = 0; k < ne; k++) {
      int a = edgeA[k], b = edgeB[k];
      if (dirty[a] <= iter && dirty[b] <= iter)
        continue;
      V f = contact(mul(add(out[a], out[b]), .5f), 0);
      if (len(f) > 0) {
        f = mul(f, amount * .9f);
        out[a] = add(out[a], f);
        out[b] = add(out[b], f);
        dirty[a] = dirty[b] = iter + 2;
        again = 1;
      }
    }
    if (iter >= 3 && iter < 10) {
      if (worst >= 0) {
        if (iter >= 4 && len(hit) > sq(.003f))
          spread(worst, mul(escape(worst, hit), amount), iter, .065f);
        else
          spread(worst, mul(hit, amount * .94f), iter, .04f);
      }
      if (loose >= 0)
        spread(loose, mul(gap, amount * .64f), iter, .058f);
    }
    for (int r = 0; r < 3; r++)
      for (int k = 0; k < ne; k++) {
        U a = edgeA[k], b = edgeB[k];
        if (dirty[a] <= iter && dirty[b] <= iter)
          continue;
        V d = sub(out[a], out[b]);
        float l = len(d);
        if (l > limit[k] + 1e-7f) {
          V adjust = mul(d, amount * .49f * (1 - __builtin_sqrtf(limit[k] / l)));
          out[a] = sub(out[a], adjust);
          out[b] = add(out[b], adjust);
          dirty[a] = dirty[b] = iter + 2;
          if (l > limit[k] + .000004f)
            again = 1;
        }
      }
    if (!again)
      break;
  }
  return 1;
}
API(ptr) void *ptr(int k) {
  void *list[] = {body, cloak, out, faces, inner, clothFaces};
  return list[k];
}
