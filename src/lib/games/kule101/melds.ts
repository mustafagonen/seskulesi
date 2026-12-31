import { COLORS, isWild, okeyFace, tileFace, tileValue, type Tile, type TileColor } from './tiles';
import type { Meld } from './types';

/**
 * 101 Okey Plus per kuralları:
 *  - Seri: aynı renk, ardışık, en az 3 taş. 1 ile 13 birbirine bağlanmaz; 12-13-1 per olmaz.
 *  - Grup: aynı sayı, farklı renkler, 3 ya da 4 taş.
 *  - Çift: aynı renk ve sayıda iki taş.
 *  - Okey (gösterge+1) her taşın yerine geçer, sahte okey okeyin yüzünü taşır.
 */

type Okey = { color: TileColor; n: number };

const okeyOf = (indicator: Tile): Okey => okeyFace(indicator);

export interface RunSlot {
  tile: Tile;
  n: number;
  wild: boolean;
}

/** Seriyi çözer: taşları sıraya dizer, okeylerin hangi sayıyı temsil ettiğini bulur. */
export function resolveRun(tiles: Tile[], indicator: Tile): RunSlot[] | null {
  const len = tiles.length;
  if (len < 3 || len > 13) return null;
  const okey = okeyOf(indicator);
  const reals: { tile: Tile; color: TileColor; n: number }[] = [];
  const wilds: Tile[] = [];
  for (const tile of tiles) {
    const f = tileFace(tile, okey);
    if (f.wild) wilds.push(tile);
    else reals.push({ tile, color: f.color, n: f.n });
  }
  if (!reals.length) return null;
  const color = reals[0].color;
  const byN = new Map<number, Tile>();
  for (const r of reals) {
    if (r.color !== color || byN.has(r.n)) return null;
    byN.set(r.n, r.tile);
  }
  let best: RunSlot[] | null = null;
  let bestPts = -1;
  for (let s = 1; s + len - 1 <= 13; s++) {
    let placed = 0;
    let pts = 0;
    for (let k = 0; k < len; k++) {
      const n = s + k;
      pts += n;
      if (byN.has(n)) placed++;
    }
    if (placed !== reals.length || pts <= bestPts) continue;
    const slots: RunSlot[] = [];
    let w = 0;
    for (let k = 0; k < len; k++) {
      const n = s + k;
      const real = byN.get(n);
      slots.push(real ? { tile: real, n, wild: false } : { tile: wilds[w++], n, wild: true });
    }
    best = slots;
    bestPts = pts;
  }
  return best;
}

function setNumber(tiles: Tile[], indicator: Tile): number {
  const okey = okeyOf(indicator);
  for (const t of tiles) {
    const f = tileFace(t, okey);
    if (!f.wild) return f.n;
  }
  return 0;
}

export function isValidSet(tiles: Tile[], indicator: Tile) {
  if (tiles.length < 3 || tiles.length > 4) return false;
  const okey = okeyOf(indicator);
  const colors = new Set<string>();
  let n = 0;
  let reals = 0;
  for (const t of tiles) {
    const f = tileFace(t, okey);
    if (f.wild) continue;
    if (n && f.n !== n) return false;
    n = f.n;
    if (colors.has(f.color)) return false;
    colors.add(f.color);
    reals++;
  }
  return reals >= 1;
}

export function isValidRun(tiles: Tile[], indicator: Tile) {
  return resolveRun(tiles, indicator) !== null;
}

export function isValidPair(tiles: Tile[], indicator: Tile) {
  if (tiles.length !== 2) return false;
  const okey = okeyOf(indicator);
  const [a, b] = tiles.map((t) => tileFace(t, okey));
  if (a.wild || b.wild) return true;
  return a.color === b.color && a.n === b.n;
}

export function isValidMeld(tiles: Tile[], indicator: Tile, prefer?: Meld['type']) {
  if (prefer === 'pair') return isValidPair(tiles, indicator);
  if (prefer === 'set') return isValidSet(tiles, indicator);
  if (prefer === 'run') return isValidRun(tiles, indicator);
  if (tiles.length === 2) return isValidPair(tiles, indicator);
  return isValidSet(tiles, indicator) || isValidRun(tiles, indicator);
}

function runPts(tiles: Tile[], indicator: Tile) {
  const slots = resolveRun(tiles, indicator);
  return slots ? slots.reduce((s, x) => s + x.n, 0) : -1;
}

function setPts(tiles: Tile[], indicator: Tile) {
  return isValidSet(tiles, indicator) ? setNumber(tiles, indicator) * tiles.length : -1;
}

export function classifyMeld(tiles: Tile[], indicator: Tile): Meld['type'] | null {
  if (isValidPair(tiles, indicator)) return 'pair';
  const s = setPts(tiles, indicator);
  const r = runPts(tiles, indicator);
  if (s < 0 && r < 0) return null;
  return r > s ? 'run' : 'set';
}

/** Perin puanı: okey temsil ettiği sayı kadar sayılır. */
export function meldPoints(tiles: Tile[], indicator: Tile) {
  const type = classifyMeld(tiles, indicator);
  if (type === 'run') return runPts(tiles, indicator);
  if (type === 'set') return setPts(tiles, indicator);
  const okey = okeyOf(indicator);
  return tiles.reduce((sum, t) => sum + tileValue(t, okey), 0);
}

export function groupsPoints(groups: Tile[][], indicator: Tile) {
  return groups.reduce((sum, g) => sum + meldPoints(g, indicator), 0);
}

/** Istakada yan yana duran geçerli perlerin puanı. Bozuk ya da ayrılmış grup sayılmaz. */
export function arrangedMeldPoints(groups: Tile[][], indicator: Tile) {
  return groups.reduce((sum, g) => {
    if (g.length < 3 || !(isValidSet(g, indicator) || isValidRun(g, indicator))) return sum;
    return sum + meldPoints(g, indicator);
  }, 0);
}

/** Per taşlarını gösterim sırasına dizer ve tipini söyler. */
export function arrangeMeld(tiles: Tile[], indicator: Tile): { type: Meld['type']; tiles: Tile[] } | null {
  const type = classifyMeld(tiles, indicator);
  if (!type) return null;
  if (type === 'run') {
    const slots = resolveRun(tiles, indicator);
    if (slots) return { type, tiles: slots.map((s) => s.tile) };
  }
  if (type === 'set') {
    const okey = okeyOf(indicator);
    const order = (t: Tile) => {
      const f = tileFace(t, okey);
      return f.wild ? 99 : COLORS.indexOf(f.color);
    };
    return { type, tiles: [...tiles].sort((a, b) => order(a) - order(b)) };
  }
  return { type, tiles: [...tiles] };
}

/** Taşı masadaki bir pere işler; olmuyorsa null. */
export function attachToMeld(meld: Meld, tile: Tile, indicator: Tile): Tile[] | null {
  if (meld.type === 'pair') return null;
  const next = [...meld.tiles, tile];
  if (meld.type === 'set') {
    if (!isValidSet(next, indicator)) return null;
    return arrangeMeld(next, indicator)?.tiles ?? null;
  }
  const slots = resolveRun(next, indicator);
  return slots ? slots.map((s) => s.tile) : null;
}

/** Perdeki okeyin yerine gerçek taşı koyar; okeyi alır. */
export function swapWildInMeld(
  meld: Meld,
  handTile: Tile,
  indicator: Tile,
): { tiles: Tile[]; wild: Tile } | null {
  if (meld.type === 'pair') return null;
  const okey = okeyOf(indicator);
  if (isWild(handTile, okey)) return null;
  const face = tileFace(handTile, okey);
  const wilds = meld.tiles.filter((t) => isWild(t, okey));
  if (!wilds.length) return null;

  if (meld.type === 'run') {
    const slots = resolveRun(meld.tiles, indicator);
    if (!slots) return null;
    const slot = slots.find((s) => s.wild && s.n === face.n);
    if (!slot) return null;
    const real = slots.find((s) => !s.wild);
    if (!real || tileFace(real.tile, okey).color !== face.color) return null;
    const tiles = meld.tiles.map((t) => (t.id === slot.tile.id ? handTile : t));
    const next = resolveRun(tiles, indicator);
    return next ? { tiles: next.map((s) => s.tile), wild: slot.tile } : null;
  }

  const n = setNumber(meld.tiles, indicator);
  if (face.n !== n) return null;
  const used = new Set(meld.tiles.filter((t) => !isWild(t, okey)).map((t) => tileFace(t, okey).color));
  if (used.has(face.color)) return null;
  const wild = wilds[0];
  const tiles = meld.tiles.map((t) => (t.id === wild.id ? handTile : t));
  if (!isValidSet(tiles, indicator)) return null;
  return { tiles: arrangeMeld(tiles, indicator)?.tiles ?? tiles, wild };
}

/* ------------------------------------------------------------------ */
/* Optimal per çözücü                                                  */
/* ------------------------------------------------------------------ */

interface Cand {
  cells: number[];
  k: number;
  pts: number;
}

interface Node {
  pts: number;
  used: number;
  cand: Cand | null;
}

const cellOf = (color: TileColor, n: number) => COLORS.indexOf(color) * 13 + (n - 1);

function candidates(pivot: number, counts: number[], w: number): Cand[] {
  const out: Cand[] = [];
  const c = Math.floor(pivot / 13);
  const n = (pivot % 13) + 1;

  // Grup: pivot + diğer renklerden seçilenler (+ okey)
  const others: number[] = [];
  for (let d = 0; d < 4; d++) {
    if (d !== c && counts[d * 13 + n - 1] > 0) others.push(d);
  }
  const m = others.length;
  for (let mask = 0; mask < 1 << m; mask++) {
    const picked: number[] = [];
    for (let i = 0; i < m; i++) if (mask & (1 << i)) picked.push(others[i] * 13 + n - 1);
    const size = 1 + picked.length;
    for (let k = Math.max(0, 3 - size); k <= Math.min(w, 4 - size); k++) {
      out.push({ cells: [pivot, ...picked], k, pts: n * (size + k) });
    }
  }

  // Seri: pivotu içeren her pencere. 1 ile 13 bağlanmaz.
  for (let s = Math.max(1, n - 12); s <= n; s++) {
    for (let e = Math.max(n, s + 2); e <= Math.min(13, s + 12); e++) {
      const cells: number[] = [];
      let k = 0;
      let pts = 0;
      let ok = true;
      for (let q = s; q <= e; q++) {
        const cell = c * 13 + q - 1;
        pts += q;
        if (counts[cell] > 0) cells.push(cell);
        else if (++k > w) {
          ok = false;
          break;
        }
      }
      if (ok) out.push({ cells, k, pts });
    }
  }
  return out;
}

interface Solver {
  memo: Map<string, Node>;
  counts: number[];
}

function dfs(solver: Solver, w: number): Node {
  const { counts, memo } = solver;
  let pivot = -1;
  for (let i = 0; i < 52; i++) {
    if (counts[i] > 0) {
      pivot = i;
      break;
    }
  }
  if (pivot < 0) return { pts: 0, used: 0, cand: null };
  const key = `${counts.join('')}|${w}`;
  const hit = memo.get(key);
  if (hit) return hit;

  counts[pivot]--;
  const skip = dfs(solver, w);
  counts[pivot]++;
  let best: Node = { pts: skip.pts, used: skip.used, cand: null };

  for (const cand of candidates(pivot, counts, w)) {
    for (const cell of cand.cells) counts[cell]--;
    const rest = dfs(solver, w - cand.k);
    for (const cell of cand.cells) counts[cell]++;
    const pts = rest.pts + cand.pts;
    const used = rest.used + cand.cells.length + cand.k;
    if (pts > best.pts || (pts === best.pts && used > best.used)) best = { pts, used, cand };
  }
  memo.set(key, best);
  return best;
}

export interface Solution {
  groups: Tile[][];
  points: number;
  used: number;
}

const solveCache = new Map<string, Solution>();

function handSignature(hand: Tile[], indicator: Tile, force: string) {
  return `${indicator.id}|${force}|${hand.map((t) => t.id).sort().join(',')}`;
}

/**
 * Eldeki taşlardan, toplam puanı en yüksek olacak şekilde ayrık perler kurar.
 * force verilirse o taş mutlaka bir perin içinde olur (olamıyorsa null).
 */
export function solveHand(hand: Tile[], indicator: Tile, force?: Tile): Solution | null {
  const sig = handSignature(hand, indicator, force?.id ?? '');
  const cached = solveCache.get(sig);
  if (cached) return cached;

  const okey = okeyOf(indicator);
  const counts = new Array<number>(52).fill(0);
  const pools = new Map<number, Tile[]>();
  const wildPool: Tile[] = [];
  for (const tile of hand) {
    const f = tileFace(tile, okey);
    if (f.wild) {
      wildPool.push(tile);
      continue;
    }
    const cell = cellOf(f.color, f.n);
    counts[cell]++;
    const pool = pools.get(cell) ?? [];
    if (force && tile.id === force.id) pool.unshift(tile);
    else pool.push(tile);
    pools.set(cell, pool);
  }
  const w = wildPool.length;
  const solver: Solver = { memo: new Map(), counts };

  const moves: Cand[] = [];
  let rootPts = 0;
  let rootUsed = 0;

  if (force) {
    const ff = tileFace(force, okey);
    if (ff.wild) {
      const free = solveHand(hand, indicator);
      return free && free.groups.some((g) => g.some((t) => t.id === force.id)) ? free : null;
    } else {
      const pivot = cellOf(ff.color, ff.n);
      let best: { pts: number; used: number; cand: Cand } | null = null;
      for (const cand of candidates(pivot, counts, w)) {
        for (const cell of cand.cells) counts[cell]--;
        const rest = dfs(solver, w - cand.k);
        for (const cell of cand.cells) counts[cell]++;
        const pts = rest.pts + cand.pts;
        const used = rest.used + cand.cells.length + cand.k;
        if (!best || pts > best.pts || (pts === best.pts && used > best.used)) best = { pts, used, cand };
      }
      if (!best) return null;
      moves.push(best.cand);
      rootPts = best.cand.pts;
      rootUsed = best.cand.cells.length + best.cand.k;
      for (const cell of best.cand.cells) counts[cell]--;
    }
  }

  let wLeft = w - moves.reduce((s, m) => s + m.k, 0);
  const startCounts = [...counts];
  dfs(solver, wLeft);
  // Çözümü yeniden oku
  const walkCounts = [...startCounts];
  let guard = 0;
  while (guard++ < 60) {
    let pv = -1;
    for (let i = 0; i < 52; i++) if (walkCounts[i] > 0) { pv = i; break; }
    if (pv < 0) break;
    const node = solver.memo.get(`${walkCounts.join('')}|${wLeft}`);
    if (!node) break;
    if (!node.cand) {
      walkCounts[pv]--;
      continue;
    }
    moves.push(node.cand);
    for (const cell of node.cand.cells) walkCounts[cell]--;
    wLeft -= node.cand.k;
  }

  const groups: Tile[][] = [];
  for (const mv of moves) {
    const tiles: Tile[] = [];
    for (const cell of mv.cells) {
      const t = pools.get(cell)?.shift();
      if (t) tiles.push(t);
    }
    for (let i = 0; i < mv.k; i++) {
      const t = wildPool.shift();
      if (t) tiles.push(t);
    }
    const arranged = arrangeMeld(tiles, indicator);
    if (arranged && arranged.type !== 'pair') groups.push(arranged.tiles);
  }
  groups.sort((a, b) => meldPoints(b, indicator) - meldPoints(a, indicator));
  const points = groupsPoints(groups, indicator);
  const used = groups.reduce((n, g) => n + g.length, 0);
  const result: Solution = { groups, points, used };
  if (solveCache.size > 4000) solveCache.clear();
  solveCache.set(sig, result);
  return result;
}

/** Çift açma: en çok çifti bulur. force verilirse o taş bir çiftin içinde olur. */
export function solvePairs(hand: Tile[], indicator: Tile, force?: Tile): Tile[][] {
  const okey = okeyOf(indicator);
  const buckets = new Map<number, Tile[]>();
  const wilds: Tile[] = [];
  for (const tile of hand) {
    const f = tileFace(tile, okey);
    if (f.wild) {
      wilds.push(tile);
      continue;
    }
    const cell = cellOf(f.color, f.n);
    const list = buckets.get(cell) ?? [];
    list.push(tile);
    buckets.set(cell, list);
  }
  const pairs: Tile[][] = [];
  const singles: Tile[] = [];
  for (const list of buckets.values()) {
    if (force) list.sort((a, b) => (a.id === force.id ? -1 : b.id === force.id ? 1 : 0));
    for (let i = 0; i + 1 < list.length; i += 2) pairs.push([list[i], list[i + 1]]);
    if (list.length % 2) singles.push(list[list.length - 1]);
  }
  // Kalan tekleri okeylerle eşle (en yüksek değerliler önce)
  singles.sort((a, b) => tileValue(b, okey) - tileValue(a, okey));
  while (singles.length && wilds.length) pairs.push([singles.shift()!, wilds.shift()!]);
  while (wilds.length >= 2) pairs.push([wilds.shift()!, wilds.shift()!]);
  if (force && !pairs.some((p) => p.some((t) => t.id === force.id))) {
    const f = tileFace(force, okey);
    if (!f.wild || wilds.length === 0) return pairs;
  }
  return pairs;
}

export function findAutoMelds(hand: Tile[], indicator: Tile, mode: 'series' | 'pairs', force?: Tile): Tile[][] {
  if (mode === 'pairs') return solvePairs(hand, indicator, force);
  return solveHand(hand, indicator, force)?.groups ?? [];
}

export function canOpen(groups: Tile[][], indicator: Tile, mode: 'series' | 'pairs') {
  if (!groups.length) return false;
  if (mode === 'pairs') return groups.length >= 5 && groups.every((g) => isValidPair(g, indicator));
  if (!groups.every((g) => g.length >= 3 && (isValidSet(g, indicator) || isValidRun(g, indicator)))) return false;
  return groupsPoints(groups, indicator) >= 101;
}

/**
 * Per kurmak/açmak elde hiç taş bırakmıyorsa, atacak bir taş kalsın diye
 * bir taşı (ya da gerekirse bir peri) çıkarır. Mümkün değilse null.
 * `keep` verilirse (yerden alınan taş) o taş perlerde kalır.
 */
export function leaveOne(
  groups: Tile[][],
  handCount: number,
  indicator: Tile,
  mode: 'series' | 'pairs',
  needPoints: boolean,
  keep?: Tile,
): Tile[][] | null {
  const total = groups.reduce((s, g) => s + g.length, 0);
  if (total < handCount) return groups;
  const ok = (g: Tile[][]) => (needPoints ? canOpen(g, indicator, mode) : g.every((x) => isValidMeld(x, indicator)));
  let best: Tile[][] | null = null;
  let bestPts = -1;
  const consider = (candidate: Tile[][]) => {
    if (!candidate.length || !ok(candidate)) return;
    if (keep && !candidate.some((g) => g.some((t) => t.id === keep.id))) return;
    const pts = mode === 'pairs' ? candidate.length : groupsPoints(candidate, indicator);
    if (pts > bestPts) {
      best = candidate;
      bestPts = pts;
    }
  };
  groups.forEach((g, gi) => {
    const without = groups.filter((_, i) => i !== gi);
    consider(without);
    if (mode === 'pairs') return;
    if (g.length > 3) {
      const trims = isValidSet(g, indicator) && !isValidRun(g, indicator)
        ? g.map((_, i) => g.filter((__, j) => j !== i))
        : [g.slice(1), g.slice(0, -1)];
      for (const t of trims) {
        if (!isValidMeld(t, indicator)) continue;
        const arranged = arrangeMeld(t, indicator);
        consider(groups.map((x, i) => (i === gi ? arranged?.tiles ?? t : x)));
      }
    }
  });
  return best;
}

export function sortHand(hand: Tile[], indicator: Tile, mode: 'color' | 'number') {
  const okey = okeyOf(indicator);
  return [...hand].sort((a, b) => {
    const fa = tileFace(a, okey);
    const fb = tileFace(b, okey);
    if (mode === 'number') return fa.n - fb.n || fa.color.localeCompare(fb.color);
    return COLORS.indexOf(fa.color) - COLORS.indexOf(fb.color) || fa.n - fb.n;
  });
}
