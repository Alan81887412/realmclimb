# 快速減面（meshoptimizer，C++）：保留原頂點、UV 接縫不破；取代 decimate.py（Python QEM 太慢，200 萬面要 10 分鐘）
import ctypes, os, numpy as np
_lib = ctypes.CDLL(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mo', 'libsimp.so'))
_lib.simp.restype = ctypes.c_size_t
P = ctypes.c_void_p
_lib.simp.argtypes = [P, ctypes.c_size_t, P, ctypes.c_size_t, P, ctypes.c_size_t, P, ctypes.c_size_t,
                      ctypes.c_size_t, ctypes.c_float, ctypes.c_int, P, P]

def simplify(V, F, target, UV=None, N=None, wuv=1.0, wn=0.3, err=1.0, lock_border=False):
    """V (n,3)、F (m,3)；回傳新的 F（索引指向原頂點）"""
    V = np.ascontiguousarray(V, np.float32); F = np.ascontiguousarray(F, np.uint32).ravel()
    cols = []; w = []
    if UV is not None: cols.append(np.asarray(UV, np.float32)[:, :2]); w += [wuv, wuv]
    if N is not None:
        Nn = np.asarray(N, np.float32)[:, :3]; Nn = Nn / (np.linalg.norm(Nn, axis=1, keepdims=True) + 1e-12)
        cols.append(Nn); w += [wn] * 3
    A = np.ascontiguousarray(np.concatenate(cols, 1), np.float32) if cols else np.zeros((1, 1), np.float32)
    W = np.array(w, np.float32) if w else np.zeros(1, np.float32)
    out = np.empty_like(F); re = ctypes.c_float(0)
    n = _lib.simp(F.ctypes.data, len(F), V.ctypes.data, len(V), A.ctypes.data, A.shape[1] if cols else 0, W.ctypes.data, len(w),
                  int(target) * 3, ctypes.c_float(err), 1 if lock_border else 0, out.ctypes.data, ctypes.byref(re))
    return out[:n].reshape(-1, 3).astype(np.int64), re.value

def compact(F, *attrs):
    used = np.unique(F); remap = -np.ones(int(F.max()) + 1 if len(F) else 1, np.int64); remap[used] = np.arange(len(used))
    return remap[F], [a[used] for a in attrs]
