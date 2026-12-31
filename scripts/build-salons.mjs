/**
 * Oyun salonlarının bulanık arka planları: `node scripts/build-salons.mjs [klasör] [ad,ad]` → public/casino/salon-*.webp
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
  'salon-okey': { seed: 21, bg: ['#0d4c61', '#07222f', '#020b10'], glow: ['#35c6e6', '#ffc861'], accent: '#7fe4ff' },
  'salon-linkup': { seed: 27, stadium: true, bg: ['#123a5a', '#0a1d31', '#040b14'], glow: ['#dff3ff', '#ffd27a'], accent: '#ffe6b0' },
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

/** Gece stadyumu: ışık kuleleri, tribün ve biçilmiş çim. LinkUp XI'in salonu. */
function stadium(c) {
  const rng = rngOf(c.seed), w = 1600, h = 900, pitch = 560;
  let s = `<defs>${blur('b2', 2)}${blur('b5', 5)}${blur('b14', 14)}${blur('b40', 40)}${blur('b80', 80)}${radial('bg', [[0, c.bg[0]], [0.55, c.bg[1]], [1, c.bg[2]]], 'cx=".5" cy=".3" r=".8"')}${linear('grass', [[0, '#1f8f4e'], [0.35, '#12663a'], [1, '#06301d']])}${linear('stand', [[0, '#0b1c2e'], [1, '#13304a']])}${linear('fall', [[0, '#02070d', 0.35], [0.3, '#02070d', 0], [0.6, '#02070d', 0.1], [1, '#02070d', 0.66]])}</defs><rect width="${w}" height="${h}" fill="url(#bg)"/>`;
  // tribünler: iki kat, ortada alçalan yay
  for (const [y, dip, o] of [[250, 60, 1], [390, 40, 0.9]]) s += `<path d="M0,${y - 40}Q${w / 2},${y + dip} ${w},${y - 40}L${w},${pitch + 20}L0,${pitch + 20}Z" fill="url(#stand)" opacity="${o}" filter="url(#b5)"/><path d="M0,${y - 40}Q${w / 2},${y + dip} ${w},${y - 40}" fill="none" stroke="${c.glow[1]}" stroke-width="5" opacity=".55" filter="url(#b5)"/>`;
  for (let i = 0; i < 1500; i++) {
    const x = rng() * w, k = (x - w / 2) / (w / 2), top = 262 - 40 * k * k, y = top + rng() * (pitch - top - 14);
    s += `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(2 + rng() * 3.2)}" fill="${['#e9f4ff', '#ffd27a', '#7fb7e8', '#d23c3c', '#2fae66', '#f4f0e6'][Math.floor(rng() * 6)]}" opacity="${f1(0.15 + rng() * 0.5)}"${i % 3 ? '' : ' filter="url(#b2)"'}/>`;
  }
  // saha: perspektifle daralan biçme şeritleri ve çizgiler
  s += `<rect y="${pitch}" width="${w}" height="${h - pitch}" fill="url(#grass)"/>`;
  for (let i = -9; i < 9; i += 2) s += `<path d="M${w / 2 + i * 70},${pitch}L${w / 2 + (i + 1) * 70},${pitch}L${w / 2 + (i + 1) * 260},${h}L${w / 2 + i * 260},${h}Z" fill="#fff" opacity=".055" filter="url(#b5)"/>`;
  s += `<g fill="none" stroke="#fff" stroke-width="6" opacity=".38" filter="url(#b2)"><path d="M0,${pitch + 14}H${w}"/><ellipse cx="${w / 2}" cy="${pitch + 150}" rx="330" ry="84"/><path d="M0,${pitch + 150}H${w}"/></g>`;
  // ışık kuleleri ve huzmeleri
  for (const [x, y, dx] of [[150, 96, 420], [1450, 96, -420], [520, 60, 170], [1080, 60, -170]]) {
    const big = y > 80 ? 1 : 0.7;
    s += `<path d="M${x - 40},${y}L${x + 40},${y}L${x + dx + 300},${h}L${x + dx - 260},${h}Z" fill="${c.glow[0]}" opacity=".1" filter="url(#b40)"/><ellipse cx="${x}" cy="${y}" rx="${230 * big}" ry="${120 * big}" fill="${c.glow[0]}" opacity=".5" filter="url(#b80)"/>`;
    for (let r = 0; r < 4; r++) for (let k = 0; k < 6; k++) s += `<circle cx="${x + (k - 2.5) * 27 * big}" cy="${y + (r - 1.5) * 25 * big}" r="${f1(9.5 * big)}" fill="#fff" opacity=".95" filter="url(#b2)"/>`;
  }
  // altın konfeti ışıltısı
  for (let i = 0; i < 90; i++) {
    const x = rng() * w, y = 40 + rng() * 760, r = 5 + rng() ** 2 * 24;
    s += `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}" fill="${rng() < 0.65 ? c.glow[1] : c.accent}" opacity="${f1((0.06 + rng() * 0.2) * 10) / 10}" filter="url(#b2)"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${s}<rect width="${w}" height="${h}" fill="url(#fall)"/></svg>`;
}

const only = process.argv[3]?.split(',');
mkdirSync(OUT, { recursive: true });
await Promise.all(Object.entries(SALONS).filter(([name]) => !only || only.includes(name)).map(async ([name, c]) => {
  const info = await sharp(Buffer.from((c.stadium ? stadium : salon)(c)), { unlimited: true }).blur(c.stadium ? 3 : undefined).webp({ quality: 74 }).toFile(`${OUT}/${name}.webp`);
  console.log(name, Math.round(info.size / 1024) + 'KB');
}));
