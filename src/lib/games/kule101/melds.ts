import { isWild, okeyFace, tileFace, type Tile } from './tiles';
import type { Meld } from './types';

/** 101 Plus: 13'ten sonra 1 ile seri döner (12-13-1). */
const WRAP = true;

function okeyOf(indicator: Tile) {
  return okeyFace(indicator);
}

export function meldPoints(tiles: Tile[], indicator: Tile) {
  const okey = okeyOf(indicator);
  return tiles.reduce((sum, tile) => {
    if (isWild(tile, okey)) {
      return sum + guessWildValue(tiles, tile, indicator);
    }
    return sum + (tile.fake ? okey.n : tile.n);
  }, 0);
}

function guessWildValue(tiles: Tile[], wild: Tile, indicator: Tile) {
  const okey = okeyOf(indicator);
  const others = tiles.filter((t) => t.id !== wild.id).map((t) => tileFace(t, okey));
  if (others.length >= 2 && others.every((f) => f.n === others[0].n)) return others[0].n;
  const nums = others.map((f) => f.n).sort((a, b) => a - b);
  if (nums.length >= 2) {
    if (WRAP && nums.includes(12) && nums.includes(13)) return 1;
    if (WRAP && nums.includes(13) && nums.includes(1)) return 12;
    const hole = missingInRun(nums);
    if (hole) return hole;
    return Math.min(13, Math.max(1, nums[nums.length - 1] + 1));
  }
  return okey.n;
}

function missingInRun(nums: number[]) {
  for (let i = 1; i < nums.length; i++) {
    if (nums[i] === nums[i - 1] + 2) return nums[i] - 1;
  }
  return 0;
}

export function isValidSet(tiles: Tile[], indicator: Tile) {
  if (tiles.length < 3 || tiles.length > 4) return false;
  const okey = okeyOf(indicator);
  const faces = tiles.map((t) => tileFace(t, okey));
  const wilds = faces.filter((f) => f.wild).length;
  const real = faces.filter((f) => !f.wild);
  if (!real.length) return false;
  const n = real[0].n;
  const colors = new Set<string>();
  for (const f of real) {
    if (f.n !== n) return false;
    if (colors.has(f.color)) return false;
    colors.add(f.color);
  }
  return real.length + wilds >= 3 && real.length + wilds <= 4;
}

export function isValidRun(tiles: Tile[], indicator: Tile) {
  if (tiles.length < 3) return false;
  const okey = okeyOf(indicator);
  const faces = tiles.map((t) => tileFace(t, okey));
  const wilds = faces.filter((f) => f.wild);
  const real = faces.filter((f) => !f.wild);
  if (!real.length) return false;
  const color = real[0].color;
  if (real.some((f) => f.color !== color)) return false;
  const nums = real.map((f) => f.n).sort((a, b) => a - b);
  if (new Set(nums).size !== nums.length) return false;
  if (WRAP && nums.includes(1) && nums.includes(13)) {
    return canWrapRun(nums, wilds.length, tiles.length);
  }
  let gaps = 0;
  for (let i = 1; i < nums.length; i++) gaps += nums[i] - nums[i - 1] - 1;
  return gaps <= wilds.length && real.length + wilds.length === tiles.length;
}

function canWrapRun(nums: number[], wilds: number, total: number) {
  const high = nums.filter((n) => n >= 12);
  const low = nums.filter((n) => n <= 2);
  if (!high.length || !low.length) return false;
  return high.length + low.length + wilds === total;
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

export function classifyMeld(tiles: Tile[], indicator: Tile): Meld['type'] | null {
  if (isValidPair(tiles, indicator)) return 'pair';
  if (isValidSet(tiles, indicator)) return 'set';
  if (isValidRun(tiles, indicator)) return 'run';
  return null;
}

export function groupsPoints(groups: Tile[][], indicator: Tile) {
  return groups.reduce((sum, g) => sum + meldPoints(g, indicator), 0);
}

/** Eldeki perleri açgözlü tara: önce uzun seriler, sonra gruplar. */
export function findAutoMelds(hand: Tile[], indicator: Tile, mode: 'series' | 'pairs'): Tile[][] {
  if (mode === 'pairs') return findPairs(hand, indicator);
  return findSeriesMelds(hand, indicator);
}

function findPairs(hand: Tile[], indicator: Tile) {
  const used = new Set<string>();
  const pairs: Tile[][] = [];
  for (let i = 0; i < hand.length; i++) {
    if (used.has(hand[i].id)) continue;
    for (let j = i + 1; j < hand.length; j++) {
      if (used.has(hand[j].id)) continue;
      if (isValidPair([hand[i], hand[j]], indicator)) {
        pairs.push([hand[i], hand[j]]);
        used.add(hand[i].id);
        used.add(hand[j].id);
        break;
      }
    }
  }
  return pairs;
}

function findSeriesMelds(hand: Tile[], indicator: Tile) {
  const remaining = [...hand];
  const groups: Tile[][] = [];
  let guard = 0;
  while (guard++ < 20) {
    const found = bestMeld(remaining, indicator);
    if (!found) break;
    groups.push(found);
    const ids = new Set(found.map((t) => t.id));
    for (let i = remaining.length - 1; i >= 0; i--) {
      if (ids.has(remaining[i].id)) remaining.splice(i, 1);
    }
  }
  return groups;
}

function bestMeld(hand: Tile[], indicator: Tile): Tile[] | null {
  const okey = okeyOf(indicator);
  const wilds = hand.filter((t) => isWild(t, okey));
  const normals = hand.filter((t) => !isWild(t, okey));
  let best: Tile[] | null = null;
  let bestScore = 0;

  for (const color of ['yellow', 'red', 'black', 'blue'] as const) {
    const ofColor = normals.filter((t) => tileFace(t, okey).color === color)
      .sort((a, b) => tileFace(a, okey).n - tileFace(b, okey).n);
    const unique: Tile[] = [];
    const seen = new Set<number>();
    for (const t of ofColor) {
      const n = tileFace(t, okey).n;
      if (seen.has(n)) continue;
      seen.add(n);
      unique.push(t);
    }
    const run = longestRun(unique, wilds, indicator);
    if (run && meldPoints(run, indicator) + run.length > bestScore) {
      best = run;
      bestScore = meldPoints(run, indicator) + run.length;
    }
  }

  for (let n = 1; n <= 13; n++) {
    const same = normals.filter((t) => tileFace(t, okey).n === n);
    const colors = new Set<string>();
    const picked: Tile[] = [];
    for (const t of same) {
      const c = tileFace(t, okey).color;
      if (colors.has(c)) continue;
      colors.add(c);
      picked.push(t);
    }
    const need = Math.max(0, 3 - picked.length);
    if (picked.length + Math.min(need, wilds.length) >= 3) {
      const set = [...picked, ...wilds.slice(0, need)];
      const score = meldPoints(set, indicator) + set.length;
      if (score > bestScore) {
        best = set;
        bestScore = score;
      }
    }
  }

  return best;
}

function longestRun(sorted: Tile[], wilds: Tile[], indicator: Tile): Tile[] | null {
  const linear = collectRun(sorted, wilds, indicator, false);
  const wrapped = WRAP ? collectRun(sorted, wilds, indicator, true) : null;
  if (!linear) return wrapped;
  if (!wrapped) return linear;
  return wrapped.length > linear.length ? wrapped : linear;
}

function collectRun(sorted: Tile[], wilds: Tile[], indicator: Tile, wrap: boolean): Tile[] | null {
  const okey = okeyOf(indicator);
  const items = sorted
    .map((t) => {
      const n = tileFace(t, okey).n;
      return { t, n: wrap && n <= 2 ? n + 13 : n };
    })
    .sort((a, b) => a.n - b.n);
  let best: Tile[] | null = null;
  for (let i = 0; i < items.length; i++) {
    const acc = [items[i].t];
    let last = items[i].n;
    let wildUsed = 0;
    for (let j = i + 1; j < items.length; j++) {
      const cur = items[j].n;
      const gap = cur - last - 1;
      if (gap < 0) continue;
      if (gap > wilds.length - wildUsed) break;
      for (let k = 0; k < gap; k++) acc.push(wilds[wildUsed++]);
      acc.push(items[j].t);
      last = cur;
    }
    if (acc.length >= 3 && (!best || acc.length > best.length)) best = acc;
  }
  return best;
}

export function canOpen(groups: Tile[][], indicator: Tile, mode: 'series' | 'pairs') {
  if (mode === 'pairs') return groups.length >= 5 && groups.every((g) => isValidPair(g, indicator));
  if (!groups.length) return false;
  if (!groups.every((g) => isValidSet(g, indicator) || isValidRun(g, indicator))) return false;
  return groupsPoints(groups, indicator) >= 101;
}

export function sortHand(hand: Tile[], indicator: Tile, mode: 'color' | 'number') {
  const okey = okeyOf(indicator);
  return [...hand].sort((a, b) => {
    const fa = tileFace(a, okey);
    const fb = tileFace(b, okey);
    if (mode === 'number') return fa.n - fb.n || fa.color.localeCompare(fb.color);
    const order = ['yellow', 'red', 'black', 'blue'];
    return order.indexOf(fa.color) - order.indexOf(fb.color) || fa.n - fb.n;
  });
}
