"""Cut the approved face-part sheets into decal PNGs for the creator (map/cc2/f/).

Modes
  green : eyes on #00B140   -> RGBA, alpha from chroma key (despilled)
  white : brows on white    -> RGBA, alpha from darkness, flat brow colour
  mul   : parts on skin #FECCA7 (noses, mouths, marks, stubble, makeup)
          RGB = 128 * pixel / skin  (ratio layer, 128 = no change), A = where it differs
          -> the creator multiplies the skin by RGB/128, so it works on every skin tone
  tint  : beards on skin    -> RGBA, alpha = darkness vs skin, RGB = unmixed beard colour
Usage: python3 face_cut.py <out_dir>
"""
import sys, json
import numpy as np
from PIL import Image
from scipy import ndimage as nd

ART = '/home/claude/approved_art/五官/'
OUT = sys.argv[1]
SKIN = np.array([254, 201, 164], float)
meta = {}


def save(name, rgba, info=None):
    Image.fromarray(np.clip(rgba, 0, 255).astype(np.uint8), 'RGBA').save(f'{OUT}/{name}.png')
    meta[name] = info or {}


def cells(a, cols, rows):
    H, W = a.shape[:2]
    for r in range(rows):
        for c in range(cols):
            yield r, c, a[int(r * H / rows):int((r + 1) * H / rows), int(c * W / cols):int((c + 1) * W / cols)]


def place(rgba, cw, ch, scale, cx, cy):
    """scale an RGBA crop and paste it so that (cx,cy) of the crop lands at the canvas centre"""
    h, w = rgba.shape[:2]
    im = Image.fromarray(np.clip(rgba, 0, 255).astype(np.uint8), 'RGBA')
    nw, nh = max(1, round(w * scale)), max(1, round(h * scale))
    im = im.resize((nw, nh), Image.LANCZOS)
    cv = Image.new('RGBA', (cw, ch), (128, 128, 128, 0))
    cv.alpha_composite(im, (round(cw / 2 - cx * scale), round(ch / 2 - cy * scale)))
    return np.array(cv).astype(float)


def bbox(m):
    ys, xs = np.where(m)
    return xs.min(), xs.max(), ys.min(), ys.max()


# ---------- eyes (green) ----------
def green_rgba(sub):
    a = sub.astype(float)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    k = g - np.maximum(r, b)
    al = 1 - np.clip((k - 20) / 50, 0, 1)
    out = np.dstack([r, np.minimum(g, np.maximum(r, b) + 10), b, al * 255])
    return out


def do_eyes():
    a = np.array(Image.open(ART + '性別專屬眼睛8款_女上男下.png').convert('RGB'))
    n = 9
    for r, c, sub in cells(a, 4, 2):
        rg = green_rgba(sub)
        x0, x1, y0, y1 = bbox(rg[..., 3] > 30)
        save(f'eye{n}', place(rg, 512, 384, 384 / 335, (x0 + x1) / 2, (y0 + y1) / 2))
        n += 1


# ---------- brows (white) ----------
def do_brows():
    a = np.array(Image.open(ART + '性別專屬眉毛8款_女上男下.png').convert('RGB')).astype(float)
    col = np.array([78, 42, 16], float)
    n = 8
    for r, c, sub in cells(a, 4, 2):
        L = sub.mean(2)
        al = np.clip((250 - L) / (250 - 70), 0, 1)
        rg = np.dstack([np.broadcast_to(col, sub.shape), al * 255])
        x0, x1, y0, y1 = bbox(al > .2)
        save(f'brow{n}', place(rg, 512, 192, 1.3, (x0 + x1) / 2, (y0 + y1) / 2))
        n += 1


# ---------- ratio (mul) layers on skin ----------
def mul_rgba(sub, skin=SKIN, lo=1.5, hi=6):
    a = sub.astype(float)
    d = np.abs(a - skin).max(2)
    al = np.clip((d - lo) / (hi - lo), 0, 1)
    ratio = np.clip(128 * a / skin, 0, 255)
    return np.dstack([ratio, al * 255])


def local_skin(sub):
    """the sheet backgrounds are not perfectly flat: use the cell's own median border colour"""
    b = np.concatenate([sub[:12].reshape(-1, 3), sub[-12:].reshape(-1, 3), sub[:, :12].reshape(-1, 3), sub[:, -12:].reshape(-1, 3)])
    return np.median(b, 0)


def do_mouths():
    a = np.array(Image.open(ART + '性別專屬嘴巴8款_女上男下.png').convert('RGB'))
    crops = []
    for r, c, sub in cells(a, 4, 2):
        sk = local_skin(sub)
        rg = mul_rgba(sub, sk, 3, 10)
        m = nd.binary_opening(rg[..., 3] > 128, iterations=1)
        x0, x1, y0, y1 = bbox(m)
        crops.append((rg, (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0))
    sc = 0.86 * 512 / max(w for *_, w in crops)
    for i, (rg, cx, cy, w) in enumerate(crops):
        save(f'mo{i+1}', place(rg, 512, 256, sc, cx, cy), {'w': w * sc / 512})
    return sc


def do_noses():
    a = np.array(Image.open(ART + '鼻子8款.png').convert('RGB'))
    crops = []
    for r, c, sub in cells(a, 4, 2):
        sk = local_skin(sub)
        rg = mul_rgba(sub, sk, 3, 9)
        dark = (sub.astype(float).mean(2) < sk.mean() - 12)
        dark = nd.binary_opening(dark, iterations=1)
        x0, x1, y0, y1 = bbox(dark)
        crops.append((rg, sub.shape[1] / 2, (y0 + y1) / 2))  # anchor: horizontal centre, nose-bottom shadow
    for i, (rg, cx, cy) in enumerate(crops):
        save(f'no{i+1}', place(rg, 256, 256, 1.0, cx, cy))


def do_marks():
    a = np.array(Image.open(ART + '臉部記號8款.png').convert('RGB'))
    for i, (r, c, sub) in enumerate(cells(a, 4, 2)):
        sk = local_skin(sub)
        rg = mul_rgba(sub, sk, 3, 9)
        m = nd.binary_opening(rg[..., 3] > 60, iterations=1)
        lab, n = nd.label(m)
        sizes = nd.sum(m, lab, range(1, n + 1))
        keep = np.isin(lab, [k + 1 for k, s in enumerate(sizes) if s > 3])
        x0, x1, y0, y1 = bbox(keep)
        rg[..., 3] *= nd.binary_dilation(keep, iterations=14)
        w, h = x1 - x0 + 30, y1 - y0 + 30
        side = int(max(w, h))
        save(f'mk{i+1}', place(rg, side, side, 1.0, (x0 + x1) / 2, (y0 + y1) / 2), {'wpx': int(w), 'hpx': int(h)})


def do_beards():
    a = np.array(Image.open(ART + '鬍子6款_貼圖版.png').convert('RGB'))
    for i, (r, c, sub) in enumerate(cells(a, 3, 2)):
        sk = local_skin(sub)
        f = sub.astype(float)
        if i == 0:  # stubble: darken-only ratio layer
            rg = mul_rgba(np.minimum(f, sk), sk, 4, 12)
        else:
            L, Ls = f @ [.299, .587, .114], sk @ [.299, .587, .114]
            al = np.clip((Ls - L) / (Ls - 80), 0, 1)
            col = (f - sk * (1 - al[..., None])) / np.maximum(al[..., None], 1e-3)
            col = np.where(al[..., None] > .02, np.clip(col, 0, 255), 0)
            rg = np.dstack([col, al * 255])
        m = rg[..., 3] > 40
        x0, x1, y0, y1 = bbox(m)
        side = 512
        save(f'bd{i+1}', place(rg, side, side, 1.0, (x0 + x1) / 2, (y0 + y1) / 2), {'bbox': [int(x0), int(x1), int(y0), int(y1)]})


def do_makeup():
    a = np.array(Image.open(ART + '女性眼妝8款_臉上_格1素顏.png').convert('RGB')).astype(float)
    H, W = 341, 512
    cs = [a[r * H:(r + 1) * H, k * W:(k + 1) * W] for r in range(3) for k in range(3)]
    b = cs[0]
    L = b @ [.299, .587, .114]
    sat = b.max(2) - b.min(2)
    # left eye (viewer's left) : find its dark outline in the bare cell
    eye = (L < 150) | ((L > 225) & (sat < 40))
    eye[:, :40] = 0; eye[:, 256:] = 0; eye[:90] = 0; eye[290:] = 0
    lab, n = nd.label(eye)
    sizes = nd.sum(eye, lab, range(1, n + 1))
    big = np.isin(lab, np.argsort(sizes)[-3:] + 1)
    ex0, ex1, ey0, ey1 = bbox(big)
    ecx, ecy, ew = (ex0 + ex1) / 2, (ey0 + ey1) / 2, ex1 - ex0
    eyem = nd.binary_fill_holes(nd.binary_closing(big, iterations=3))
    eyem = nd.binary_dilation(eyem, iterations=2)
    face = nd.binary_fill_holes((L > 160) & (b[..., 0] > 200))
    face = nd.binary_erosion(face, iterations=10)
    brow = (L < 150); brow[ int(ey0) - 2:] = 0
    eyem |= nd.binary_dilation(brow, iterations=9)
    for i in range(1, 9):
        c = cs[i]
        ratio = np.clip(128 * c / np.maximum(b, 1), 0, 255)
        d = np.abs(c - b).max(2)
        al = np.clip((d - 6) / 10, 0, 1)
        dist, (iy, ix) = nd.distance_transform_edt(eyem, return_indices=True)
        al = al[iy, ix] * np.clip(1 - dist / 10, 0, 1); ratio = ratio[iy, ix]  # under the eye outline: continue the nearest makeup (the eye decal is drawn on top)
        m = al > .3
        lab, n = nd.label(m)
        sizes = nd.sum(m, lab, range(1, n + 1))
        keep = np.isin(lab, [k + 1 for k, s in enumerate(sizes) if s > 25])
        al *= nd.binary_dilation(keep, iterations=10)
        yy, xx = np.mgrid[:H, :W]
        e = np.hypot((xx - ecx) / (0.85 * ew), (yy - ecy) / (0.75 * ew))
        al *= np.clip((1.0 - e) / .12, 0, 1) * face
        rg = np.dstack([ratio, al * 255])
        win = 1.8 * ew
        save(f'mu{i}', place(rg, 512, 384, 512 / win, ecx, ecy), {'eyeFrac': ew / win})
    return ew


do_eyes(); do_brows(); do_mouths(); do_noses(); do_marks(); do_beards(); do_makeup()
json.dump(meta, open(f'{OUT}/_meta.json', 'w'), ensure_ascii=False, indent=1)
print('ok', len(meta))
