// 狼皮披肩的局部碰撞。所有長度以公尺表示，工作區由所有角色輪流使用。
typedef struct {
  float x, y, z;
} V;
typedef unsigned short U;
#define N 9592
#define B 20000
#define F 30000
#define W 128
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
static int heads[W * W], next[MAX], which[MAX], start[W * W], end[W * W], list[MAX];
static float ox, oy;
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
  for (int i = 0; i < W * W; i++)
    heads[i] = 0;
  int n = 1;
  for (int i = 0; i < nf; i++) {
    V p = body[faces[3 * i]], q = body[faces[3 * i + 1]], r = body[faces[3 * i + 2]];
    int x = col(lo(p.x, lo(q.x, r.x))), y = row(lo(p.y, lo(q.y, r.y))), u = col(hi(p.x, hi(q.x, r.x))),
        v = row(hi(p.y, hi(q.y, r.y)));
    if (x >= W || u < 0 || y >= W || v < 0)
      continue;
    V a = sub(q, p), b = sub(r, p);
    float d = a.x * b.y - a.y * b.x;
    if (ab(d) < 1e-13f)
      continue;
    proj[i] = (Tri){p.x, p.y, p.z, b.y / d, -b.x / d, -a.y / d, a.x / d, a.z, b.z, d > 0 ? 1 : -1};
    for (int j = y < 0 ? 0 : y; j <= v && j < W; j++)
      for (int k = x < 0 ? 0 : x; k <= u && k < W; k++) {
        if (n == MAX)
          return 0;
        int cell = j * W + k;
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
static V candidate(V p, float dx, float dy, float *best, V win, int lining) {
  float d0 = sq(dx) + sq(dy);
  if (d0 >= *best)
    return win;
  int inside = ray(p.x + dx, p.y + dy, p.z);
  if (!inside && !lining) {
    *best = d0;
    return (V){dx, dy, 0};
  }
  for (int i = 0; i < count; i++) {
    float dz = z[i] - p.z + sign[i] * .0035f;
    float d = d0 + sq(dz);
    if (d >= *best)
      continue;
    int sum = 0;
    for (int k = 0; k < count; k++)
      if (z[k] > p.z + dz)
        sum += sign[k];
    if (!sum && !unbalanced) {
      *best = d;
      win = (V){dx, dy, dz};
    }
  }
  return win;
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
static int stamp[G * G], frame;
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
static V nearby(V p, int lining) {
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
// 原始內緣維持貼合，毛尖只處理穿透。
static V project(V p, int lining) {
  int in = ray(p.x, p.y, p.z);
  if (!in && !lining)
    return (V){0, 0, 0};
  if (!in)
    for (int i = 0; i < count; i++)
      if (ab(z[i] - p.z) < .021f)
        return (V){0, 0, 0};
  V win = nearby(p, lining);
  if (!in) {
    float d = __builtin_sqrtf(len(win));
    if (d < .017f)
      return (V){0, 0, 0};
    win = mul(win, 1 - .011f / d);
  }
  return win;
}
#define S 44
#define CELLS (S * S * S)
static int ids[CELLS], idx[N][8], used[CELLS], ng;
static V move[CELLS], sum[CELLS], ref[N];
static float w[N][8], tot[CELLS];
API(init) void init(void) {
  for (int i = 0; i < CELLS; i++)
    ids[i] = -1;
  ng = 0;
  for (int i = 0; i < N; i++) {
    V v = mul(sub(cloak[i], (V){-.4f, .62f, -.4f}), 50.f);
    int x = v.x, y = v.y, z = v.z;
    int start = x * S * S + y * S + z;
    if ((unsigned)start >= CELLS - S * S - S - 1)
      start = 0;
    for (int k = 0; k < 8; k++) {
      int cell = start + (k & 1) * S * S + ((k >> 1) & 1) * S + (k >> 2);
      if (ids[cell] < 0) {
        used[ng] = cell;
        ids[cell] = ng++;
      }
      idx[i][k] = ids[cell];
      w[i][k] = (k & 1 ? v.x - x : 1 + x - v.x) * (k & 2 ? v.y - y : 1 + y - v.y) *
                (k & 4 ? v.z - z : 1 + z - v.z);
    }
  }
}
static inline V sample(int i) {
  V q = {0, 0, 0};
  for (int k = 0; k < 8; k++)
    q = add(q, mul(move[idx[i][k]], w[i][k]));
  return q;
}
// 2 cm 控制格以三線性插值平滑毛束位移，每輪交錯取樣。最後逐點處理殘餘碰撞。
static void smooth(void) {
  for (int i = 0; i < ng; i++)
    move[i] = (V){0, 0, 0};
  for (int iteration = 0; iteration < 12; iteration++) {
    for (int i = 0; i < ng; i++) {
      V q = move[i];
      sum[i] = (V){0, 0, 0};
      tot[i] = .02f;
      int step[] = {1, S, S * S};
      for (int j = 0; j < 3; j++)
        for (int a = -1; a <= 1; a += 2) {
          int other = ids[used[i] + step[j] * a];
          if (other < 0)
            continue;
          V f = sub(move[other], q);
          float weight = len(f) > sq(.008f) ? 1.f : .15f;
          sum[i] = add(sum[i], mul(f, weight));
          tot[i] += weight;
        }
    }
    for (int i = iteration % 19; i < N; i += 19) {
      V p = add(cloak[i], sample(i));
      V f = project(p, inner[i]);
      if (!len(f))
        continue;
      for (int k = 0; k < 8; k++) {
        int g = idx[i][k];
        float a = w[i][k] * (inner[i] ? 12 : 6);
        sum[g] = add(sum[g], mul(f, a));
        tot[g] += a;
      }
    }
    for (int i = 0; i < ng; i++)
      move[i] = add(move[i], mul(sum[i], .9f / tot[i]));
  }
}
// 限制相鄰毛束的相對位移，按綁定姿勢焊合 UV 縫。
static U edges[50000], clothFaces[30000], pairs[N];
static int ne;
static void stitch(void) {
  ne = 0;
  for (int i = 0; i < 30000; i += 3)
    for (int j = 0; j < 3; j++) {
      int a = clothFaces[i + j], b = clothFaces[i + (j + 1) % 3];
      if (a >= b || a >= N || b >= N)
        continue;
      edges[ne++] = a;
      edges[ne++] = b;
    }
  for (int i = 0; i < N && ne < 49998; i++)
    if (pairs[i] < i) {
      edges[ne++] = i;
      edges[ne++] = pairs[i];
    }
}
static void relax(void) {
  for (int i = 0; i < N; i++)
    ref[i] = sub(out[i], cloak[i]);
  for (int k = 0; k < 7; k++)
    for (int j = 0; j < ne; j += 2) {
      int a = edges[j], b = edges[j + 1];
      V v = sub(ref[a], ref[b]);
      float d = len(v);
      float max = .25f * len(sub(cloak[a], cloak[b])) + .0000001f;
      if (d > max) {
        v = mul(v, .48f * (1 - __builtin_sqrtf(max / d)));
        ref[a] = sub(ref[a], v);
        ref[b] = add(ref[b], v);
      }
    }
  for (int i = 0; i < N; i++) {
    V p = add(cloak[i], ref[i]);
    V delta = project(p, inner[i]);
    if (!len(delta))
      out[i] = p;
    else if (len(delta) < len(sub(out[i], p)) && !ray(p.x + delta.x, p.y + delta.y, p.z + delta.z))
      out[i] = add(p, delta);
  }
}
API(solve) int solve(int nf) {
  ox = oy = 0;
  for (int i = 0; i < N; i++) {
    ox += cloak[i].x;
    oy += cloak[i].y;
  }
  ox /= N;
  oy /= N;
  if (!build(nf))
    return 0;
  frame++;
  smooth();
  for (int i = 0; i < N; i++) {
    V p = add(cloak[i], sample(i));
    V q = project(p, inner[i]);
    V h = add(p, q);
    if (len(q) > 0 && ray(h.x, h.y, h.z)) {
      float best = 100;
      V u = nearby(p, inner[i]);
      h = add(p, u);
      if (ray(h.x, h.y, h.z)) {
        V v = candidate(p, u.x, u.y, &best, (V){0, 0, 0}, 1);
        if (best >= 1)
          v = candidate(p, 0, 0, &best, v, 1);
        h = add(p, v);
      }
    }
    out[i] = h;
  }
  stitch();
  relax();
  return 1;
}
API(ptr) void *ptr(int k) {
  void *list[] = {body, cloak, out, faces, inner, clothFaces, pairs};
  return list[k];
}
