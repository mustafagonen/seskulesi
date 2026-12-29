import * as THREE from 'three';
import {
  BACK, BACK_LINE, BLACK, CARD_FONT, CROWN, CROWN_PATH, faceSpec, isRed, LABEL, PAPER, RED, SUIT_PATH, VH, VW,
} from './art';

/** Sahnelerdeki bütün dokular canvas ile çizilir. Kart kodu: suit * 13 + rank (rank 0 = 2 … 12 = As). */
const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const TEX_W = 400;

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d') as CanvasRenderingContext2D] as const;
}

function toTexture(c: HTMLCanvasElement, renderer: THREE.WebGLRenderer) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy());
  return t;
}

function shape(g: CanvasRenderingContext2D, d: string, x: number, y: number, scale: number) {
  g.save();
  g.translate(x, y); g.scale(scale, scale);
  g.fill(new Path2D(d));
  g.restore();
}

function base(g: CanvasRenderingContext2D) {
  g.setTransform(TEX_W / VW, 0, 0, TEX_W / VW, 0, 0);
  g.fillStyle = PAPER; g.fillRect(0, 0, VW, VH);
}
/** Üst üste binen beyaz kartları ayıran ince kenar. */
function edge(g: CanvasRenderingContext2D) {
  g.strokeStyle = '#a9adb6'; g.lineWidth = 4;
  g.beginPath(); g.roundRect(1, 1, VW - 2, VH - 2, 17); g.stroke();
}

function paintFace(g: CanvasRenderingContext2D, card: number) {
  const suit = Math.floor(card / 13);
  const f = faceSpec(RANKS[card % 13]);
  base(g);
  g.fillStyle = isRed(suit) ? RED : BLACK;
  g.font = `700 ${LABEL.size}px ${CARD_FONT}`;
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.save();
  g.translate(LABEL.x, LABEL.y);
  if (f.labelWidth) g.scale(f.labelWidth / g.measureText(f.label).width, 1);
  g.fillText(f.label, 0, 0);
  g.restore();
  shape(g, SUIT_PATH[suit], f.suit.x, f.suit.y, f.suit.size / 100);
  shape(g, SUIT_PATH[suit], f.big.x, f.big.y, f.big.size / 100);
  if (f.crown) { g.fillStyle = CROWN; shape(g, CROWN_PATH[f.label], f.crown.x, f.crown.y, f.crown.w / 100); }
  edge(g);
}

function paintBack(g: CanvasRenderingContext2D) {
  base(g);
  g.fillStyle = BACK; g.beginPath(); g.roundRect(13, 13, VW - 26, VH - 26, 10); g.fill();
  g.strokeStyle = BACK_LINE; g.lineWidth = 3; g.beginPath(); g.roundRect(27, 27, VW - 54, VH - 54, 6); g.stroke();
  g.fillStyle = BACK_LINE; shape(g, SUIT_PATH[0], VW / 2 - 40, VH / 2 - 42, 0.8);
  edge(g);
}

export function cardTextures(renderer: THREE.WebGLRenderer) {
  const H = Math.round((TEX_W * VH) / VW);
  const ctx: CanvasRenderingContext2D[] = [];
  const faces = Array.from({ length: 52 }, (_, i) => {
    const [c, g] = canvas(TEX_W, H);
    ctx.push(g);
    paintFace(g, i);
    return toTexture(c, renderer);
  });
  const [bc, bg] = canvas(TEX_W, H);
  paintBack(bg);
  // Yazı tipi sonradan inerse sayılar onunla yeniden çizilir.
  const font = `700 ${LABEL.size}px Outfit`;
  if (!document.fonts.check(font)) {
    void document.fonts.load(font, 'AKQJ1234567890').then(() => {
      ctx.forEach((g, i) => { paintFace(g, i); faces[i].needsUpdate = true; });
    }).catch(() => {});
  }
  return { faces, back: toTexture(bc, renderer) };
}

/** Çuha: ortası aydınlık, çok hafif doku, altın bahis çizgisi, kenarda ışık şeridinin yansıması. */
export function feltTexture(renderer: THREE.WebGLRenderer, w: number, h: number, [inner, outer]: [string, string], inset: number, led: string) {
  const S = 2048;
  const [c, g] = canvas(S, Math.round((S * h) / w));
  const H = c.height;
  const grd = g.createRadialGradient(S / 2, H / 2, S * 0.1, S / 2, H / 2, S * 0.56);
  grd.addColorStop(0, inner); grd.addColorStop(1, outer);
  g.fillStyle = grd; g.fillRect(0, 0, S, H);
  const img = g.getImageData(0, 0, S, H);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 6;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  const ring = (k: number) => { g.beginPath(); g.roundRect(k, k, S - 2 * k, H - 2 * k, H / 2 - k); g.stroke(); };
  g.save();
  g.strokeStyle = led; g.globalCompositeOperation = 'screen';
  for (let i = 0; i < 14; i++) { g.globalAlpha = 0.05; g.lineWidth = 12 + i * 13; ring(0); }
  g.restore();
  const k = (inset * S) / w;
  g.strokeStyle = 'rgba(240,199,110,.5)'; g.lineWidth = 5; ring(k);
  g.strokeStyle = 'rgba(240,199,110,.28)'; g.lineWidth = 2; ring(k + 13);
  return toTexture(c, renderer);
}

export function logoTexture(renderer: THREE.WebGLRenderer, text: string) {
  const [c, g] = canvas(1024, 128);
  const draw = () => {
    g.clearRect(0, 0, 1024, 128);
    g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `700 84px ${CARD_FONT}`;
    g.fillText(text.split('').join('\u2009\u2009'), 512, 68);
  };
  draw();
  const t = toTexture(c, renderer);
  void document.fonts.load('700 84px Outfit').then(() => { draw(); t.needsUpdate = true; }).catch(() => {});
  return t;
}

/** Fiş kenarı: renk bantlı. */
export function chipTexture(renderer: THREE.WebGLRenderer, color: string) {
  const [c, g] = canvas(256, 32);
  g.fillStyle = color; g.fillRect(0, 0, 256, 32);
  g.fillStyle = '#f4f1ea';
  for (let i = 0; i < 6; i++) g.fillRect((i * 256) / 6 + 12, 0, 16, 32);
  // Üst üste duran fişler tek tek seçilsin.
  g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 0, 256, 3); g.fillRect(0, 29, 256, 3);
  return toTexture(c, renderer);
}

/** Fiş üst yüzü. */
export function chipTopTexture(renderer: THREE.WebGLRenderer, color: string, label: string, ink = '#f4f1ea') {
  const [c, g] = canvas(256, 256);
  g.fillStyle = color; g.beginPath(); g.arc(128, 128, 128, 0, Math.PI * 2); g.fill();
  g.fillStyle = ink;
  for (let i = 0; i < 6; i++) {
    g.save(); g.translate(128, 128); g.rotate((i * Math.PI) / 3);
    g.fillRect(-16, -128, 32, 30); g.restore();
  }
  g.strokeStyle = ink; g.lineWidth = 5;
  g.beginPath(); g.arc(128, 128, 86, 0, Math.PI * 2); g.stroke();
  g.font = `700 ${label.length > 2 ? 68 : 84}px ${CARD_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(label, 128, 134);
  return toTexture(c, renderer);
}

/** Dağıtıcı düğmesi. */
export function dealerTexture(renderer: THREE.WebGLRenderer) {
  const [c, g] = canvas(128, 128);
  g.fillStyle = '#ffffff'; g.beginPath(); g.arc(64, 64, 64, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#17191f'; g.font = `700 84px ${CARD_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('D', 64, 70);
  return toTexture(c, renderer);
}
