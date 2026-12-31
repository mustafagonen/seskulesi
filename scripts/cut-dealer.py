"""Kurpiyer fotoğrafını saydamlaştırır ve salonların kıyafet rengiyle kaydeder.

    python scripts/cut-dealer.py <foto.png>   →  public/casino/kurpiyer-<salon>[-s].webp
    python scripts/cut-dealer.py <foto.png> public/casino kurpiyer-bey   →  evli modunun erkek kurpiyeri
    python scripts/cut-dealer.py public/casino/kurpiyer-batak.webp public/casino kurpiyer okey,linkup
        →  fotoğraf elde yokken, kırmızı kıyafetli hazır görselden yalnızca adı verilen salonlar

Kıyafetin renk değiştirecek yeri doygun kırmızı olmalı. Fotoğraf düz bir fon önünde olmalı.
Gerekenler: numpy, scipy, pillow; fotoğraftan kesmek için ayrıca opencv-python ve pymatting.
"""
import sys
import numpy as np
from PIL import Image
from scipy import ndimage as ni

SRC, OUT = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else 'public/casino'
NAME = sys.argv[3] if len(sys.argv) > 3 else 'kurpiyer'
ONLY = sys.argv[4].split(',') if len(sys.argv) > 4 else None
SUIT = NAME != 'kurpiyer'  # ceket yakadan başlar; kol ile gövde arasındaki boşluk alt kenara açılır
RGBA = np.asarray(Image.open(SRC).convert('RGBA')).astype(np.float64) / 255
I = RGBA[..., :3]
READY = RGBA[..., 3].min() == 0  # zaten saydamlaştırılmış
H, W = I.shape[:2]
yy, xx = np.mgrid[0:H, 0:W]


def blur(a, s):
    return ni.gaussian_filter(a, s, truncate=3)


def background():
    """Fonu kenarlardan başlayarak yumuşak bir yüzeye oturtur; ona benzeyen her yer fondur."""
    x, y = (xx / W - .5).ravel(), (yy / H - .5).ravel()
    P = np.stack([x ** i * y ** j for i in range(4) for j in range(4 - i)], 1)
    F = I.reshape(-1, 3)
    m = np.zeros((H, W), bool)
    m[:int(H * .42), :int(W * .16)] = m[:int(H * .42), int(W * .86):] = True
    m[:, :int(W * .03)] = m[:, int(W * .975):] = True
    for _ in range(6):
        idx = np.flatnonzero(m.ravel())
        idx = idx[::max(1, len(idx) // 60000)]
        C, *_ = np.linalg.lstsq(P[idx], F[idx], rcond=None)
        B = (P @ C).reshape(H, W, 3)
        near = np.abs(cv2.GaussianBlur(I - B, (0, 0), 1.6)).max(2) < .045
        lab, n = ni.label(near)
        size = ni.sum(near, lab, range(n + 1))
        edge = np.unique(np.r_[lab[0], lab[:, 0], lab[:, -1], lab[-1] if SUIT else lab[0]])
        # Kenara değmeyen ama büyük ve düz parçalar kol ile gövde arasındaki boşluklardır.
        flat = [k for k in range(1, n + 1) if size[k] > 1200 and I[lab == k].std(0).max() < .02]
        m = np.isin(lab, [k for k in edge if k])
        # Boşluğa bitişik gölgeli ten sızmasın diye ince uzantılar budanır.
        gap = np.isin(lab, flat) & ~m & (np.abs(cv2.GaussianBlur(I - B, (0, 0), 2.5)).max(2) < .028)
        gap = cv2.morphologyEx(gap.astype(np.uint8), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15))) > 0
        m |= ni.binary_dilation(gap, iterations=2) & near
    return m


def cut():
    """Fotoğraftan saydamlık ve kenarlardan arındırılmış renk çıkarır."""
    bg = background()
    fg = ni.binary_opening(~bg, iterations=2)
    lab, n = ni.label(fg)
    fg = lab == 1 + np.argmax(ni.sum(fg, lab, range(1, n + 1)))
    holes = ni.binary_fill_holes(fg) & ~fg
    hs, hn = ni.label(holes)
    for k in range(1, hn + 1):  # takı ve saç içindeki ufak delikler gövdedendir
        if (hs == k).sum() < 1200:
            fg |= hs == k
    # Saçın çevresinde geniş, düz ten ve kumaş kenarında dar belirsizlik bandı
    hairy = cv2.GaussianBlur(((yy < H * .5) & (xx > W * .15) & (xx < W * .87)).astype(np.float32), (0, 0), 8) > .5
    tri = np.full((H, W), .5)
    tri[np.where(hairy, ni.binary_erosion(fg, iterations=13, border_value=1), ni.binary_erosion(fg, iterations=4, border_value=1))] = 1
    far = ~ni.binary_dilation(fg, iterations=3)
    tri[np.where(hairy, ~ni.binary_dilation(~bg, iterations=8), far)] = 0
    alpha = np.clip((estimate_alpha_cf(I, tri) - .03) / .94, 0, 1)
    return alpha, estimate_foreground_ml(I, alpha)


if READY:
    alpha, color = RGBA[..., 3], I
else:
    import cv2
    from pymatting import estimate_alpha_cf, estimate_foreground_ml
    alpha, color = cut()
PAD = int(H * .03)  # başın üstünde nefes payı
row = (yy - (PAD if READY else 0)) / H  # hazır görselde pay zaten vardır

# Elbise maskesi: doygun kırmızı, dudakların altında
r, g, b = color[..., 0], color[..., 1], color[..., 2]
top = np.maximum(r, .02)
red = np.clip((.40 - np.maximum(g, b) / top) / .16, 0, 1)
# Parlak kıvrımlar pembeye döner: yeşil ile mavi eşittir (tende ve saçta yeşil belirgin yüksektir)
shine = np.clip((.80 - g / top) / .1, 0, 1) * np.clip((.15 - (g - b) / top) / .06, 0, 1) * (r > .45)
near = ni.maximum_filter(red > .8, 25)
dress = np.maximum(red, shine * near) * (row > (.345 if SUIT else .47))
if SUIT:  # yakanın dışında ten yoktur: kenardaki sıcak ışık da kumaştır
    only = (row > .42) | ((row > .345) & (np.abs(xx / W - .49) > .17))
    dress = np.maximum(dress, np.clip((r / np.maximum(g, .02) - 1.1) / .2, 0, 1) * only)
if READY:  # siyah yakadaki sıkıştırma gürültüsü kırmızı sayılmasın
    dress = dress * np.clip((blur(r, 3) - (.13 if SUIT else .04)) / .09, 0, 1)
dress = blur(dress, .8)[..., None]
light = (r * .9 + g * .6 + b * .5)[..., None] * (.8 if SUIT else 1)


def cloth(stops):
    """Kumaşın ışığını koruyup rengini değiştirir. stops: gölge → parlak."""
    s = np.array([[int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)] for h in stops])
    k = np.linspace(0, 1, len(s))
    t = np.clip(light[..., 0] / 1.05, 0, 1)
    return color * (1 - dress) + np.dstack([np.interp(t, k, s[:, i]) for i in range(3)]) * dress


LOOKS = {
    'batak': color,
    'poker': cloth(['#0a0320', '#2a1070', '#5b2fc4', '#9a72f5', '#d9c6ff']),
    'blackjack': cloth(['#01120c', '#04402c', '#0b7d55', '#35c08a', '#c4f7de']),
    'okey': cloth(['#010f16', '#05394c', '#0b7190', '#38b4d2', '#c9f3fc']),
    'linkup': cloth(['#221204', '#7c4d14', '#d0983c', '#f6d694', '#fffaf0']),
}
for name, c in LOOKS.items():
    if ONLY and name not in ONLY:
        continue
    px = (np.dstack([c, alpha]).clip(0, 1) * 255).round().astype(np.uint8)
    px[alpha == 0] = 0
    if not READY:
        px = np.vstack([np.zeros((PAD, W, 4), np.uint8), px])[:int(W * 1.25)]
    im = Image.fromarray(px)
    for tag, w in (('', W), ('-s', 600)):
        out = im if w == W else im.resize((w, round(w * 1.25)), Image.LANCZOS)
        out.save(f'{OUT}/{NAME}-{name}{tag}.webp', quality=88, method=6, alpha_quality=92)
    print(name, im.size)
