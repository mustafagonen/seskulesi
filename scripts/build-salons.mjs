/**
 * Kumarhane salonlarının bulanık arka planları: `node scripts/build-salons.mjs` → public/casino/salon-*.webp
 * Kurpiyer görselleri ayrı üretilir: `scripts/cut-dealer.py`.
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';

const OUT = process.argv[2] ?? 'public/casino';

function rngOf(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const f1 = (n) => Math.round(n * 10) / 10;
const blur = (id, s) => `<filter id="${id}" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="${s}"/></filter>`;
const radial = (id, stops, extra = '') => `<radialGradient id="${id}" ${extra}>${stops.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('')}</radialGradient>`;
const linear = (id, stops, extra = 'x1="0" y1="0" x2="0" y2="1"') => `<linearGradient id="${id}" ${extra}>${stops.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('')}</linearGradient>`;

/** Odak dışı kumarhane salonu: masanın arkasında durur, bulanık olduğu için kartların netliğini bozmaz. */
const SALONS = {
  'salon-batak': { seed: 3, bg: ['#5e0d22', '#2a0612', '#0d0207'], glow: ['#ff4d6d', '#ffb347'], accent: '#ff5f8a' },
  'salon-poker': { seed: 9, bg: ['#33206e', '#150b36', '#070314'], glow: ['#9a6bff', '#ffc25e'], accent: '#c58bff' },
  'salon-blackjack': { seed: 14, bg: ['#0c4a3b', '#08241f', '#030b0a'], glow: ['#3fe0a5', '#ffc861'], accent: '#6ff0c8' },
};
function salon(c) {
  const rng = rngOf(c.seed), w = 1600, h = 900;
  let s = `<defs>${blur('b3', 3)}${blur('b10', 10)}${blur('b30', 30)}${blur('b70', 70)}${radial('bg', [[0, c.bg[0]], [0.55, c.bg[1]], [1, c.bg[2]]], 'cx=".5" cy=".22" r=".85"')}${linear('fall', [[0, '#000', 0], [0.55, '#000', 0.15], [1, '#000', 0.72]])}</defs><rect width="${w}" height="${h}" fill="url(#bg)"/>`;
  // ışık huzmeleri
  for (const [x, dx, o] of [[220, 260, 0.2], [560, -120, 0.13], [1040, 120, 0.13], [1380, -260, 0.2]]) s += `<path d="M${x - 14},-20L${x + 14},-20L${x + dx + 190},${h}L${x + dx - 190},${h}Z" fill="${c.glow[1]}" opacity="${o}" filter="url(#b30)"/>`;
  // kemerli duvar: altın çerçeveler ve içlerinden sızan ışık
  for (let i = 0; i < 9; i++) {
    const x = 20 + i * 195, top = 120 + Math.abs(i - 4) * 14;
    s += `<path d="M${x - 62},640L${x - 62},${top + 70}C${x - 62},${top - 24} ${x + 62},${top - 24} ${x + 62},${top + 70}L${x + 62},640Z" fill="${i % 2 ? c.glow[0] : c.glow[1]}" opacity="${i % 2 ? 0.16 : 0.2}" filter="url(#b30)"/><path d="M${x - 70},640L${x - 70},${top + 66}C${x - 70},${top - 36} ${x + 70},${top - 36} ${x + 70},${top + 66}L${x + 70},640" fill="none" stroke="${c.glow[1]}" stroke-width="7" opacity=".5" filter="url(#b10)"/>`;
  }
  // avizeler
  for (const x of [330, 800, 1270]) {
    s += `<ellipse cx="${x}" cy="70" rx="190" ry="90" fill="${c.glow[1]}" opacity=".5" filter="url(#b70)"/>`;
    for (let i = 0; i < 70; i++) { const a = rng() * 6.283, r = rng() ** 0.6; s += `<circle cx="${f1(x + Math.cos(a) * r * 150)}" cy="${f1(62 + Math.sin(a) * r * 58)}" r="${f1(2.5 + rng() * 6)}" fill="${rng() < 0.4 ? '#fff' : '#ffe2a0'}" opacity="${f1(0.35 + rng() * 0.6)}" filter="url(#b3)"/>`; }
  }
  // uzaktaki makinelerin ekranları
  for (let i = 0; i < 16; i++) { const x = i < 8 ? i * 62 + 10 : w - (i - 8) * 62 - 60; s += `<rect x="${x}" y="${440 + (i % 8) * 6}" width="44" height="74" rx="10" fill="${[c.accent, c.glow[1], '#7ecbff', c.glow[0]][i % 4]}" opacity=".5" filter="url(#b10)"/>`; }
  // bokeh
  for (let i = 0; i < 150; i++) {
    const x = rng() * w, y = 60 + rng() ** 1.4 * 640, r = 7 + rng() ** 2 * 38, col = rng() < 0.6 ? c.glow[1] : rng() < 0.6 ? c.accent : '#fff4dc', o = 0.08 + rng() * 0.3 * (1 - y / 900);
    s += `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}" fill="${col}" opacity="${f1(o * 10) / 10}" filter="url(#b3)"/><circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}" fill="none" stroke="${col}" stroke-width="2" opacity="${f1(o * 14) / 10}" filter="url(#b3)"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${s}<rect width="${w}" height="${h}" fill="url(#fall)"/></svg>`;
}

mkdirSync(OUT, { recursive: true });
await Promise.all(Object.entries(SALONS).map(async ([name, c]) => {
  const info = await sharp(Buffer.from(salon(c)), { unlimited: true }).webp({ quality: 74 }).toFile(`${OUT}/${name}.webp`);
  console.log(name, Math.round(info.size / 1024) + 'KB');
}));
