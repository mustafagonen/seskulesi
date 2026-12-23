import * as THREE from 'three';

/**
 * Kart yüzleri, kart sırtı, çuha, halı ve fiş dokuları tamamen canvas ile çizilir.
 * Kart kodu: suit * 13 + rank (rank 0 = 2 … 12 = As), suit: 0 ♠, 1 ♥, 2 ♦, 3 ♣.
 */

export const CARD_W = 256;
export const CARD_H = 358;
const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const RED = '#b3121f';
const BLACK = '#15171c';
const FONT = '"Georgia", "Times New Roman", serif';

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d') as CanvasRenderingContext2D] as const;
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function toTexture(c: HTMLCanvasElement, renderer: THREE.WebGLRenderer, repeat?: number) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); }
  t.needsUpdate = true;
  return t;
}

/** Kağıt dokusu: hafif krem, çok ince gren. */
function paper(g: CanvasRenderingContext2D) {
  const grd = g.createLinearGradient(0, 0, CARD_W, CARD_H);
  grd.addColorStop(0, '#fffdf7');
  grd.addColorStop(1, '#f3eee2');
  g.fillStyle = grd;
  roundRect(g, 0, 0, CARD_W, CARD_H, 18);
  g.fill();
  const img = g.getImageData(0, 0, CARD_W, CARD_H);
  for (let i = 0; i < img.data.length; i += 4) {
    if (img.data[i + 3] === 0) continue;
    const n = (Math.random() - 0.5) * 7;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  g.strokeStyle = 'rgba(0,0,0,.16)';
  g.lineWidth = 2;
  roundRect(g, 1, 1, CARD_W - 2, CARD_H - 2, 17);
  g.stroke();
}

function pip(g: CanvasRenderingContext2D, suit: number, x: number, y: number, size: number, flip = false) {
  g.save();
  g.translate(x, y);
  if (flip) g.rotate(Math.PI);
  g.font = `${size}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(SUITS[suit], 0, size * 0.04);
  g.restore();
}

/** Standart sayı kartı yerleşimi (x: 0 sol, 1 orta, 2 sağ kolon; y: 0..1). */
const LAYOUT: Record<number, [number, number][]> = {
  2: [[1, 0], [1, 1]],
  3: [[1, 0], [1, 0.5], [1, 1]],
  4: [[0, 0], [2, 0], [0, 1], [2, 1]],
  5: [[0, 0], [2, 0], [1, 0.5], [0, 1], [2, 1]],
  6: [[0, 0], [2, 0], [0, 0.5], [2, 0.5], [0, 1], [2, 1]],
  7: [[0, 0], [2, 0], [1, 0.25], [0, 0.5], [2, 0.5], [0, 1], [2, 1]],
  8: [[0, 0], [2, 0], [1, 0.25], [0, 0.5], [2, 0.5], [1, 0.75], [0, 1], [2, 1]],
  9: [[0, 0], [2, 0], [0, 1 / 3], [2, 1 / 3], [1, 0.5], [0, 2 / 3], [2, 2 / 3], [0, 1], [2, 1]],
  10: [[0, 0], [2, 0], [1, 1 / 6], [0, 1 / 3], [2, 1 / 3], [0, 2 / 3], [2, 2 / 3], [1, 5 / 6], [0, 1], [2, 1]],
};

/** Resimli kartlar: çerçeveli, iki başlı, taçlı, renkli kostüm desenli stilize figür. */
function court(g: CanvasRenderingContext2D, rank: number, suit: number, color: string) {
  const x0 = 46, y0 = 52, w = CARD_W - 92, h = CARD_H - 104;
  g.save();
  roundRect(g, x0, y0, w, h, 8);
  g.clip();
  const bg = g.createLinearGradient(0, y0, 0, y0 + h);
  bg.addColorStop(0, '#fbf3dc'); bg.addColorStop(1, '#efe0b8');
  g.fillStyle = bg;
  g.fillRect(x0, y0, w, h);
  const accent = suit === 1 || suit === 2 ? '#b3121f' : '#1f3f8f';
  const accent2 = '#d9a521';
  // Yarım figür, iki başlı olduğu için alt yarı döndürülerek tekrarlanır.
  const half = () => {
    const cx = CARD_W / 2;
    // Omuzlar ve kostüm
    g.fillStyle = accent;
    g.beginPath();
    g.moveTo(x0, y0 + h / 2);
    g.quadraticCurveTo(cx, y0 + h * 0.18, x0 + w, y0 + h / 2);
    g.closePath();
    g.fill();
    g.fillStyle = accent2;
    for (let i = 0; i < 5; i++) {
      g.beginPath();
      g.moveTo(cx - 52 + i * 26, y0 + h / 2);
      g.lineTo(cx - 39 + i * 26, y0 + h * 0.36);
      g.lineTo(cx - 26 + i * 26, y0 + h / 2);
      g.fill();
    }
    g.strokeStyle = '#2a1a0a'; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(x0, y0 + h / 2); g.quadraticCurveTo(cx, y0 + h * 0.18, x0 + w, y0 + h / 2); g.stroke();
    // Yüz
    g.fillStyle = '#f6d8b8';
    g.beginPath(); g.ellipse(cx, y0 + h * 0.2, 19, 23, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = '#2a1a0a';
    g.beginPath(); g.arc(cx - 7, y0 + h * 0.19, 2, 0, Math.PI * 2); g.arc(cx + 7, y0 + h * 0.19, 2, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(cx - 6, y0 + h * 0.255); g.quadraticCurveTo(cx, y0 + h * 0.27, cx + 6, y0 + h * 0.255); g.stroke();
    // Taç / şapka
    g.fillStyle = accent2;
    g.beginPath();
    if (rank === 11) { // Papaz: sivri taç
      g.moveTo(cx - 22, y0 + h * 0.13); g.lineTo(cx - 22, y0 + h * 0.04); g.lineTo(cx - 11, y0 + h * 0.09);
      g.lineTo(cx, y0 + h * 0.02); g.lineTo(cx + 11, y0 + h * 0.09); g.lineTo(cx + 22, y0 + h * 0.04); g.lineTo(cx + 22, y0 + h * 0.13);
    } else if (rank === 10) { // Kız: yuvarlak taç
      g.moveTo(cx - 20, y0 + h * 0.13); g.quadraticCurveTo(cx - 20, y0 + h * 0.03, cx, y0 + h * 0.05);
      g.quadraticCurveTo(cx + 20, y0 + h * 0.03, cx + 20, y0 + h * 0.13);
    } else { // Vale: bere
      g.moveTo(cx - 24, y0 + h * 0.13); g.quadraticCurveTo(cx - 4, y0 + h * 0.0, cx + 26, y0 + h * 0.1); g.lineTo(cx + 20, y0 + h * 0.13);
    }
    g.closePath(); g.fill(); g.stroke();
    // Yanında renk işareti
    g.fillStyle = color;
    pip(g, suit, x0 + 22, y0 + 26, 30);
  };
  half();
  g.translate(CARD_W, CARD_H);
  g.rotate(Math.PI);
  half();
  g.restore();
  g.strokeStyle = accent; g.lineWidth = 3;
  roundRect(g, x0, y0, w, h, 8); g.stroke();
  g.strokeStyle = '#d9a521'; g.lineWidth = 1.5;
  roundRect(g, x0 + 4, y0 + 4, w - 8, h - 8, 6); g.stroke();
}

export function drawFace(card: number) {
  const [c, g] = canvas(CARD_W, CARD_H);
  const suit = Math.floor(card / 13), rank = card % 13;
  const color = suit === 1 || suit === 2 ? RED : BLACK;
  paper(g);
  g.fillStyle = color;
  // Köşe indeksleri
  const corner = () => {
    g.font = `bold ${rank === 8 ? 42 : 48}px ${FONT}`;
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.fillText(RANKS[rank], 30, 56);
    pip(g, suit, 30, 82, 34);
  };
  corner();
  g.save(); g.translate(CARD_W, CARD_H); g.rotate(Math.PI); corner(); g.restore();

  if (rank === 12) {
    // As: büyük, süslü tek sembol
    g.save();
    g.shadowColor = 'rgba(0,0,0,.18)'; g.shadowBlur = 6; g.shadowOffsetY = 2;
    pip(g, suit, CARD_W / 2, CARD_H / 2, suit === 0 ? 170 : 130);
    g.restore();
    if (suit === 0) {
      g.fillStyle = '#d9a521';
      g.font = `bold 13px ${FONT}`; g.textAlign = 'center';
      g.fillText('KULE', CARD_W / 2, CARD_H / 2 + 92);
    }
  } else if (rank >= 9) {
    court(g, rank, suit, color);
    g.fillStyle = color;
  } else {
    const n = rank + 2;
    const xs = [CARD_W * 0.3, CARD_W * 0.5, CARD_W * 0.7];
    const yTop = CARD_H * 0.2, yBot = CARD_H * 0.8;
    for (const [col, fy] of LAYOUT[n]) {
      pip(g, suit, xs[col], yTop + (yBot - yTop) * fy, 52, fy > 0.5);
    }
  }
  return c;
}

/** Kart sırtı: koyu bordo, altın ince desen, ortada kule amblemi. */
export function drawBack() {
  const [c, g] = canvas(CARD_W, CARD_H);
  g.fillStyle = '#fbf7ee';
  roundRect(g, 0, 0, CARD_W, CARD_H, 18); g.fill();
  const x0 = 12, y0 = 12, w = CARD_W - 24, h = CARD_H - 24;
  g.save();
  roundRect(g, x0, y0, w, h, 10); g.clip();
  const bg = g.createRadialGradient(CARD_W / 2, CARD_H / 2, 10, CARD_W / 2, CARD_H / 2, CARD_H * 0.7);
  bg.addColorStop(0, '#8e1424'); bg.addColorStop(1, '#4a0710');
  g.fillStyle = bg; g.fillRect(x0, y0, w, h);
  g.strokeStyle = 'rgba(243,201,105,.35)'; g.lineWidth = 1.2;
  for (let i = -CARD_H; i < CARD_W + CARD_H; i += 14) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i + CARD_H, CARD_H); g.stroke();
    g.beginPath(); g.moveTo(i, CARD_H); g.lineTo(i + CARD_H, 0); g.stroke();
  }
  g.restore();
  g.strokeStyle = '#d9a521'; g.lineWidth = 3;
  roundRect(g, x0 + 6, y0 + 6, w - 12, h - 12, 8); g.stroke();
  // Amblem
  g.fillStyle = '#4a0710';
  g.beginPath(); g.ellipse(CARD_W / 2, CARD_H / 2, 54, 70, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#f3c969'; g.lineWidth = 3; g.stroke();
  g.fillStyle = '#f3c969';
  g.font = `bold 64px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('♠', CARD_W / 2, CARD_H / 2 - 8);
  g.font = `bold 15px ${FONT}`;
  g.fillText('KULE', CARD_W / 2, CARD_H / 2 + 40);
  return c;
}

export function cardTextures(renderer: THREE.WebGLRenderer) {
  const faces = Array.from({ length: 52 }, (_, i) => toTexture(drawFace(i), renderer));
  const back = toTexture(drawBack(), renderer);
  return { faces, back };
}

/** Çuha: koyu kumarhane yeşili, lif dokusu, altın baskılı çizgi ve yazı. */
export function feltTexture(renderer: THREE.WebGLRenderer, w: number, h: number) {
  const S = 2048;
  const [c, g] = canvas(S, Math.round((S * h) / w));
  const H = c.height;
  const grd = g.createRadialGradient(S / 2, H / 2, 40, S / 2, H / 2, S * 0.62);
  grd.addColorStop(0, '#1f7a4c'); grd.addColorStop(0.6, '#145e39'); grd.addColorStop(1, '#0b3d24');
  g.fillStyle = grd; g.fillRect(0, 0, S, H);
  const img = g.getImageData(0, 0, S, H);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 16;
    img.data[i] += n * 0.5; img.data[i + 1] += n; img.data[i + 2] += n * 0.6;
  }
  g.putImageData(img, 0, 0);
  // Yarış pisti biçiminde altın çizgi (oyun alanı)
  const inset = (k: number) => {
    const rx = S / 2 - k, ry = H / 2 - k;
    const r = ry;
    g.beginPath();
    g.moveTo(S / 2 - (rx - r), H / 2 - ry);
    g.lineTo(S / 2 + (rx - r), H / 2 - ry);
    g.arc(S / 2 + (rx - r), H / 2, r, -Math.PI / 2, Math.PI / 2);
    g.lineTo(S / 2 - (rx - r), H / 2 + ry);
    g.arc(S / 2 - (rx - r), H / 2, r, Math.PI / 2, (3 * Math.PI) / 2);
    g.closePath();
  };
  g.strokeStyle = 'rgba(243,201,105,.55)'; g.lineWidth = 5;
  inset(S * 0.12); g.stroke();
  g.strokeStyle = 'rgba(243,201,105,.3)'; g.lineWidth = 2;
  inset(S * 0.12 + 16); g.stroke();
  // Orta logo
  g.save();
  g.translate(S / 2, H / 2);
  g.fillStyle = 'rgba(243,201,105,.20)';
  g.font = `bold ${Math.round(S * 0.075)}px ${FONT}`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('BATAK', 0, -S * 0.012);
  g.font = `${Math.round(S * 0.022)}px ${FONT}`;
  g.fillStyle = 'rgba(243,201,105,.26)';
  g.fillText('K U L E   C A S I N O', 0, S * 0.05);
  g.font = `${Math.round(S * 0.03)}px ${FONT}`;
  g.fillText('♠   ♥   ♦   ♣', 0, -S * 0.07);
  g.restore();
  return toTexture(c, renderer);
}

/** Çuhanın lif pürüzlülüğü için tekrarlanan gürültü. */
export function noiseTexture(renderer: THREE.WebGLRenderer, size = 256, repeat = 24) {
  const [c, g] = canvas(size, size);
  const img = g.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 180 + Math.random() * 75;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = toTexture(c, renderer, repeat);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/** Kumarhane halısı: bordo zemin, altın ve lacivert tekrarlanan motif. */
export function carpetTexture(renderer: THREE.WebGLRenderer) {
  const S = 256;
  const [c, g] = canvas(S, S);
  g.fillStyle = '#3a0b12'; g.fillRect(0, 0, S, S);
  g.strokeStyle = '#7a5a1c'; g.lineWidth = 6;
  g.beginPath(); g.arc(S / 2, S / 2, 70, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#16204a';
  for (const [x, y] of [[0, 0], [S, 0], [0, S], [S, S]]) { g.beginPath(); g.arc(x, y, 52, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = '#a07a26';
  g.save(); g.translate(S / 2, S / 2);
  for (let i = 0; i < 8; i++) { g.rotate(Math.PI / 4); g.beginPath(); g.ellipse(0, 40, 9, 22, 0, 0, Math.PI * 2); g.fill(); }
  g.restore();
  g.fillStyle = '#c99a35';
  g.beginPath(); g.arc(S / 2, S / 2, 12, 0, Math.PI * 2); g.fill();
  const img = g.getImageData(0, 0, S, S);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 26;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  return toTexture(c, renderer, 46);
}

/** Ahşap kenar: koyu maun, damar desenli. */
export function woodTexture(renderer: THREE.WebGLRenderer) {
  const [c, g] = canvas(512, 64);
  g.fillStyle = '#4a2412'; g.fillRect(0, 0, 512, 64);
  for (let i = 0; i < 70; i++) {
    g.strokeStyle = `rgba(${20 + Math.random() * 40},${8 + Math.random() * 14},4,${0.25 + Math.random() * 0.35})`;
    g.lineWidth = 0.6 + Math.random() * 2;
    const y = Math.random() * 64;
    g.beginPath(); g.moveTo(0, y);
    for (let x = 0; x <= 512; x += 32) g.lineTo(x, y + Math.sin(x * 0.02 + i) * 3);
    g.stroke();
  }
  const t = toTexture(c, renderer);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(10, 1);
  return t;
}

/** Fiş kenarı: renk bantlı. */
export function chipTexture(renderer: THREE.WebGLRenderer, color: string) {
  const [c, g] = canvas(256, 32);
  g.fillStyle = color; g.fillRect(0, 0, 256, 32);
  g.fillStyle = '#f7f1e3';
  for (let i = 0; i < 8; i++) g.fillRect(i * 32 + 10, 0, 12, 32);
  return toTexture(c, renderer);
}

/** Fiş üst yüzü. */
export function chipTopTexture(renderer: THREE.WebGLRenderer, color: string, label: string) {
  const [c, g] = canvas(128, 128);
  g.fillStyle = color; g.beginPath(); g.arc(64, 64, 64, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#f7f1e3';
  for (let i = 0; i < 8; i++) {
    g.save(); g.translate(64, 64); g.rotate((i * Math.PI) / 4);
    g.fillRect(-7, -64, 14, 18); g.restore();
  }
  g.strokeStyle = '#f7f1e3'; g.lineWidth = 3;
  g.beginPath(); g.arc(64, 64, 40, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#f7f1e3'; g.font = `bold 30px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(label, 64, 66);
  return toTexture(c, renderer);
}

/** Uzaktaki kumarhane ışıkları için yumuşak parlama. */
export function glowTexture(renderer: THREE.WebGLRenderer) {
  const [c, g] = canvas(128, 128);
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,.55)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  return toTexture(c, renderer);
}

/** Dağıtıcı düğmesi. */
export function dealerTexture(renderer: THREE.WebGLRenderer) {
  const [c, g] = canvas(128, 128);
  g.fillStyle = '#f7f3ea'; g.beginPath(); g.arc(64, 64, 64, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#1a1a1a'; g.lineWidth = 4; g.beginPath(); g.arc(64, 64, 54, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#1a1a1a'; g.font = `bold 40px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('DEAL', 64, 54);
  g.font = `bold 18px ${FONT}`; g.fillText('ER', 64, 86);
  return toTexture(c, renderer);
}
