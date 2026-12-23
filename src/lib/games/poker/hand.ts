/**
 * El değerlendirme: 7 karttan en iyi 5'li. Puan büyük olan kazanır, eşitse pot bölünür.
 * Kart: suit * 13 + rank (rank 0 = 2 … 12 = As).
 */

export const RANK_CH = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const RANK_TR = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'Vale', 'Kız', 'Papaz', 'As'];
export const CAT_NAME = ['Yüksek Kart', 'Bir Çift', 'İki Çift', 'Üçlü', 'Kent', 'Floş', 'Ful', 'Kare', 'Sıralı Floş', 'Royal Floş'];

const B = 13;
const B5 = B ** 5;

/** Beş kartın puanı: kategori * 13^5 + sıralı rütbe basamakları. */
export function eval5(c0: number, c1: number, c2: number, c3: number, c4: number): number {
  const r = [c0 % 13, c1 % 13, c2 % 13, c3 % 13, c4 % 13];
  const s0 = Math.floor(c0 / 13);
  const flush = Math.floor(c1 / 13) === s0 && Math.floor(c2 / 13) === s0 && Math.floor(c3 / 13) === s0 && Math.floor(c4 / 13) === s0;
  const cnt = new Array<number>(13).fill(0);
  for (const x of r) cnt[x]++;
  // Önce adede, sonra rütbeye göre sırala
  const groups: [number, number][] = [];
  for (let k = 12; k >= 0; k--) if (cnt[k]) groups.push([cnt[k], k]);
  groups.sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  let straightTop = -1;
  if (groups.length === 5) {
    const hi = groups[0][1], lo = groups[4][1];
    if (hi - lo === 4) straightTop = hi;
    else if (hi === 12 && groups[1][1] === 3) straightTop = 3; // A-2-3-4-5
  }
  let cat: number;
  if (straightTop >= 0 && flush) cat = 8;
  else if (groups[0][0] === 4) cat = 7;
  else if (groups[0][0] === 3 && groups[1][0] === 2) cat = 6;
  else if (flush) cat = 5;
  else if (straightTop >= 0) cat = 4;
  else if (groups[0][0] === 3) cat = 3;
  else if (groups[0][0] === 2 && groups[1][0] === 2) cat = 2;
  else if (groups[0][0] === 2) cat = 1;
  else cat = 0;
  let tb = 0;
  if (cat === 8 || cat === 4) tb = straightTop * B ** 4;
  else {
    let m = B ** 4;
    for (const [, k] of groups) { tb += k * m; m /= B; }
  }
  return cat * B5 + tb;
}

export const catOf = (score: number) => Math.floor(score / B5);

const COMBOS: number[][] = (() => {
  const out: number[][] = [];
  for (let a = 0; a < 7; a++) for (let b = a + 1; b < 7; b++) {
    const keep: number[] = [];
    for (let i = 0; i < 7; i++) if (i !== a && i !== b) keep.push(i);
    out.push(keep);
  }
  return out;
})();

/** 5–7 kartın en iyi puanı. */
export function bestScore(cards: number[]): number {
  const n = cards.length;
  if (n === 5) return eval5(cards[0], cards[1], cards[2], cards[3], cards[4]);
  let best = -1;
  if (n === 6) {
    for (let skip = 0; skip < 6; skip++) {
      const k = cards.filter((_, i) => i !== skip);
      const v = eval5(k[0], k[1], k[2], k[3], k[4]);
      if (v > best) best = v;
    }
    return best;
  }
  for (const k of COMBOS) {
    const v = eval5(cards[k[0]], cards[k[1]], cards[k[2]], cards[k[3]], cards[k[4]]);
    if (v > best) best = v;
  }
  return best;
}

/** En iyi el ve onu oluşturan beş kart. */
export function bestHand(cards: number[]): { score: number; best: number[] } {
  if (cards.length < 5) return { score: -1, best: [] };
  let best = -1;
  let pick: number[] = [];
  const n = cards.length;
  const idx = [0, 1, 2, 3, 4];
  // n <= 7: tüm 5'li alt kümeleri dolaş
  const rec = (start: number, depth: number) => {
    if (depth === 5) {
      const v = eval5(cards[idx[0]], cards[idx[1]], cards[idx[2]], cards[idx[3]], cards[idx[4]]);
      if (v > best) { best = v; pick = idx.map((i) => cards[i]); }
      return;
    }
    for (let i = start; i <= n - (5 - depth); i++) { idx[depth] = i; rec(i + 1, depth + 1); }
  };
  rec(0, 0);
  return { score: best, best: pick };
}

/** "Çift As", "İki Çift, Papaz ve 7" gibi okunur el adı. */
export function handName(score: number): string {
  if (score < 0) return '';
  const cat = catOf(score);
  const d = (i: number) => Math.floor(score / B ** (4 - i)) % B;
  const r0 = d(0), r1 = d(1);
  switch (cat) {
    case 0: return `Yüksek Kart, ${RANK_TR[r0]}`;
    case 1: return `Çift ${RANK_TR[r0]}`;
    case 2: return `İki Çift, ${RANK_TR[r0]} ve ${RANK_TR[r1]}`;
    case 3: return `Üçlü ${RANK_TR[r0]}`;
    case 4: return `Kent, ${RANK_TR[r0]} yüksek`;
    case 5: return `Floş, ${RANK_TR[r0]} yüksek`;
    case 6: return `Ful, ${RANK_TR[r0]} üstü ${RANK_TR[r1]}`;
    case 7: return `Kare ${RANK_TR[r0]}`;
    case 8: return r0 === 12 ? 'Royal Floş' : `Sıralı Floş, ${RANK_TR[r0]} yüksek`;
    default: return '';
  }
}

/** Kısa kategori adı (Royal Floş ayrı). */
export function shortName(score: number) {
  const cat = catOf(score);
  if (cat === 8 && Math.floor(score / B ** 4) % B === 12) return CAT_NAME[9];
  return CAT_NAME[cat];
}

export type Rng = () => number;

function remaining(dead: Iterable<number>) {
  const used = new Set(dead);
  const out: number[] = [];
  for (let c = 0; c < 52; c++) if (!used.has(c)) out.push(c);
  return out;
}

/**
 * Bilinen kapalı kartlarla kazanma payı (bölünen pot kesirli sayılır).
 * Kalan kart 2 ya da daha azsa tam sayım, değilse Monte Carlo.
 */
export function equityKnown(holes: number[][], board: number[], iters = 1500, rng: Rng = Math.random): number[] {
  const n = holes.length;
  const win = new Array<number>(n).fill(0);
  const rest = remaining([...holes.flat(), ...board]);
  const need = 5 - board.length;
  let total = 0;
  const score = (b: number[]) => {
    let best = -1; const ws: number[] = [];
    for (let i = 0; i < n; i++) {
      const v = bestScore([...holes[i], ...b]);
      if (v > best) { best = v; ws.length = 0; ws.push(i); } else if (v === best) ws.push(i);
    }
    for (const w of ws) win[w] += 1 / ws.length;
    total++;
  };
  if (need === 0) score(board);
  else if (need === 1) for (const a of rest) score([...board, a]);
  else if (need === 2) for (let i = 0; i < rest.length; i++) for (let j = i + 1; j < rest.length; j++) score([...board, rest[i], rest[j]]);
  else {
    for (let it = 0; it < iters; it++) {
      const pool = rest.slice();
      const b = [...board];
      for (let k = 0; k < need; k++) { const j = k + Math.floor(rng() * (pool.length - k)); [pool[k], pool[j]] = [pool[j], pool[k]]; b.push(pool[k]); }
      score(b);
    }
  }
  return win.map((w) => (total ? w / total : 0));
}

/** Rastgele elli rakiplere karşı kazanma payı (bot kararları için). */
export function equityVsRandom(hole: number[], board: number[], opponents: number, iters: number, rng: Rng = Math.random): number {
  const rest = remaining([...hole, ...board]);
  const need = 5 - board.length;
  let win = 0;
  const opp = Math.max(1, opponents);
  for (let it = 0; it < iters; it++) {
    const pool = rest.slice();
    let k = 0;
    const draw = () => { const j = k + Math.floor(rng() * (pool.length - k)); [pool[k], pool[j]] = [pool[j], pool[k]]; return pool[k++]; };
    const b = [...board];
    for (let i = 0; i < need; i++) b.push(draw());
    const mine = bestScore([...hole, ...b]);
    let best = 0; let ties = 0; let lost = false;
    for (let o = 0; o < opp; o++) {
      const v = bestScore([draw(), draw(), ...b]);
      if (v > mine) { lost = true; break; }
      if (v === mine) ties++;
      best = Math.max(best, v);
    }
    if (!lost) win += 1 / (ties + 1);
  }
  return win / iters;
}
