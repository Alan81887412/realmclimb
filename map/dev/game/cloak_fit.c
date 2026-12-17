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
  for (int i = 0; i < W * W; i++)
    heads[i] = 0;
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
#define NF 3320
static U clothFaces[NF * 3];
static float limit[NF * 3];
static unsigned char dirty[N];
API(init) void init(void) {
  for (int k = 0; k < NF * 3; k++) {
    U i = clothFaces[k], j = clothFaces[k % 3 == 2 ? k - 2 : k + 1];
    float r = __builtin_sqrtf(len(sub(cloak[i], cloak[j])));
    limit[k] = sq(lo(r * 1.12f + .0008f, r + .00485f));
  }
}
static V contact(V p, int lining) {
  int in = ray(p.x, p.y, p.z);
  if (!in && !lining)
    return (V){0, 0, 0};
  if (!in)
    for (int i = 0; i < count; i++)
      if (ab(z[i] - p.z) < .023f)
        return (V){0, 0, 0};
  V f = nearby(p, lining);
  float d = __builtin_sqrtf(len(f));
  if (in)
    return d < .0015f ? (V){0, 0, 0} : mul(f, lo(.94f, .023f / d));
  return d < .018f ? (V){0, 0, 0} : mul(f, .96f * (1 - .014f / d));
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
  // 對上輪有位移的區域再作投影，交錯限制邊長。
  for (int iter = 0; iter < 4; iter++) {
    for (int i = 0; i < N; i++)
      if (dirty[i] > iter) {
        V f = contact(out[i], inner[i]);
        if (len(f) > 0) {
          out[i] = add(out[i], mul(f, amount));
          dirty[i] = iter + 2;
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
        }
    }
    for (int r = 0; r < 3; r++)
      for (int k = 0; k < NF * 3; k++) {
        U a = clothFaces[k], b = clothFaces[k % 3 == 2 ? k - 2 : k + 1];
        V d = sub(out[a], out[b]);
        float l = len(d);
        if (l > limit[k]) {
          V adjust = mul(d, amount * .49f * (1 - __builtin_sqrtf(limit[k] / l)));
          out[a] = sub(out[a], adjust);
          out[b] = add(out[b], adjust);
          dirty[a] = dirty[b] = iter + 2;
        }
      }
  }
  return 1;
}
API(ptr) void *ptr(int k) {
  void *list[] = {body, cloak, out, faces, inner, clothFaces};
  return list[k];
}
