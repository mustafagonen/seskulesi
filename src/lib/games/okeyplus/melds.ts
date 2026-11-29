import { isWild, okeyFace, tileFace, type Tile } from './tiles';
import type { Meld } from './types';

const WRAP = true; // 12-13-1 döngüsel seri

function okeyOf(indicator: Tile) {
  return okeyFace(indicator);
}

export function meldPoints(tiles: Tile[], indicator: Tile): number {
  const okey = okeyOf(indicator);
  return tiles.reduce((sum, tile) => {
    if (isWild(tile, okey)) return sum + guessWildValue(tiles, tile, indicator);
    return sum + (tile.fake ? okey.n : tile.n);
  }, 0);
}

function guessWildValue(tiles: Tile[], wild: Tile, indicator: Tile): number {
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

function missingInRun(nums: number[]): number {
  for (let i = 1; i < nums.length; i++) {
    if (nums[i] === nums[i - 1] + 2) return nums[i] - 1;
  }
  return 0;
}

export function isValidSet(tiles: Tile[], indicator: Tile): boolean {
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

export function isValidRun(tiles: Tile[], indicator: Tile): boolean {
  if (tiles.length < 3) return false;
  const okey = okeyOf(indicator);
  const faces = tiles.map((t) => tileFace(t, okey));
  const wilds = faces.filter((f) => f.wild);
  const real = faces.filter((f) => !f.wild);
  if (!real.length) return false;
  const color = real[0].color;
  if (real.some((f) => f.color !== color)) return false;

  // 1) Düz doğrusal seri (1..13 ardışık)
  const numsLinear = real.map((f) => f.n).sort((a, b) => a - b);
  if (new Set(numsLinear).size === numsLinear.length) {
    let gaps = 0;
    for (let i = 1; i < numsLinear.length; i++) gaps += numsLinear[i] - numsLinear[i - 1] - 1;
    if (gaps <= wilds.length && real.length + wilds.length === tiles.length) {
      return true;
    }
  }

  // 2) 101 Okey Wrap serisi: SADECE 13'ten sonra 1 gelebilir (... 11-12-13-1 veya 12-13-1)
  // 13-1-2 veya 12-13-1-2 ASLA GEÇERLİ DEĞİLDİR!
  if (WRAP && numsLinear.includes(1) && (numsLinear.some((n) => n >= 10) || wilds.length > 0)) {
    const numsWrap = real.map((f) => (f.n === 1 ? 14 : f.n)).sort((a, b) => a - b);
    if (numsWrap.every((n) => n >= 9) && new Set(numsWrap).size === numsWrap.length) {
      let gaps = 0;
      for (let i = 1; i < numsWrap.length; i++) gaps += numsWrap[i] - numsWrap[i - 1] - 1;
      if (gaps <= wilds.length && real.length + wilds.length === tiles.length) {
        return true;
      }
    }
  }

  return false;
}

/** Perdeki bir okeyi, yerine oturan gerçek taşla değiştir. Çift perden okey alınmaz. */
export function swapWildInMeld(meld: Meld, handTile: Tile, indicator: Tile): { tiles: Tile[]; wild: Tile } | null {
  if (meld.type === 'pair') return null;
  const okey = okeyOf(indicator);
  if (isWild(handTile, okey)) return null;
  const prefer = meld.type === 'set' ? 'set' : 'run';
  for (const wild of meld.tiles.filter((tile) => isWild(tile, okey))) {
    const tiles = meld.tiles.map((tile) => (tile.id === wild.id ? handTile : tile));
    if (isValidMeld(tiles, indicator, prefer)) return { tiles, wild };
  }
  return null;
}

export function isValidPair(tiles: Tile[], indicator: Tile): boolean {
  if (tiles.length !== 2) return false;
  const okey = okeyOf(indicator);
  const [a, b] = tiles.map((t) => tileFace(t, okey));
  if (a.wild || b.wild) return true;
  return a.color === b.color && a.n === b.n;
}

export function isValidMeld(tiles: Tile[], indicator: Tile, prefer?: Meld['type']): boolean {
  if (prefer === 'pair') return isValidPair(tiles, indicator);
  if (prefer === 'set') return isValidSet(tiles, indicator);
  if (prefer === 'run') return isValidRun(tiles, indicator);
  if (tiles.length === 2) return isValidPair(tiles, indicator);
  return isValidSet(tiles, indicator) || isValidRun(tiles, indicator);
}

export function classifyMeld(tiles: Tile[], indicator: Tile): Meld['type'] | null {
  if (tiles.length === 2 && isValidPair(tiles, indicator)) return 'pair';
  if (isValidSet(tiles, indicator)) return 'set';
  if (isValidRun(tiles, indicator)) return 'run';
  return null;
}

export function groupsPoints(groups: Tile[][], indicator: Tile): number {
  return groups.reduce((sum, g) => sum + meldPoints(g, indicator), 0);
}

export function canOpen(groups: Tile[][], indicator: Tile, mode: 'series' | 'pairs'): boolean {
  if (mode === 'pairs') return groups.length >= 5 && groups.every((g) => isValidPair(g, indicator));
  if (!groups.length) return false;
  if (!groups.every((g) => isValidSet(g, indicator) || isValidRun(g, indicator))) return false;
  return groupsPoints(groups, indicator) >= 101;
}

export function findAutoMelds(hand: Tile[], indicator: Tile, mode: 'series' | 'pairs'): Tile[][] {
  if (mode === 'pairs') return findPairs(hand, indicator);
  return findSeriesMelds(hand, indicator);
}

function findPairs(hand: Tile[], indicator: Tile): Tile[][] {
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

function findSeriesMelds(hand: Tile[], indicator: Tile): Tile[][] {
  const remaining = [...hand];
  const groups: Tile[][] = [];
  let guard = 0;

  // 1. Aşama: Önce joker/Okey harcamadan eldeki DOĞAL perleri (3'lü veya 4'lü serileri ve setleri) çıkar
  while (guard++ < 25) {
    const found = bestMeld(remaining, indicator, false);
    if (!found) break;
    groups.push(found);
    const ids = new Set(found.map((t) => t.id));
    for (let i = remaining.length - 1; i >= 0; i--) {
      if (ids.has(remaining[i].id)) remaining.splice(i, 1);
    }
  }

  // 2. Aşama: Kalan taşlarla joker/Okeyleri kullanarak tamamlanan perleri çıkar
  guard = 0;
  while (guard++ < 25) {
    const found = bestMeld(remaining, indicator, true);
    if (!found) break;
    groups.push(found);
    const ids = new Set(found.map((t) => t.id));
    for (let i = remaining.length - 1; i >= 0; i--) {
      if (ids.has(remaining[i].id)) remaining.splice(i, 1);
    }
  }

  return groups;
}

function bestMeld(hand: Tile[], indicator: Tile, allowWilds: boolean = true): Tile[] | null {
  const okey = okeyOf(indicator);
  const wilds = allowWilds ? hand.filter((t) => isWild(t, okey) || t.fake) : [];
  const normals = hand.filter((t) => !isWild(t, okey) && !t.fake);
  let best: Tile[] | null = null;
  let bestScore = 0;

  // A) Aynı Renkten Seriler (Runs)
  for (const color of ['yellow', 'red', 'black', 'blue'] as const) {
    const ofColor = normals
      .filter((t) => tileFace(t, okey).color === color)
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
    if (run) {
      const score = meldPoints(run, indicator) + run.length * 10;
      if (score > bestScore) {
        best = run;
        bestScore = score;
      }
    }
  }

  // B) Farklı Renklerden Aynı Sayılar (Sets)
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
    if (picked.length + Math.min(need, wilds.length) >= 3 && picked.length > 0) {
      const set = [...picked, ...wilds.slice(0, need)];
      const score = meldPoints(set, indicator) + set.length * 10;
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
  return wrapped.length >= linear.length ? wrapped : linear;
}

function collectRun(sorted: Tile[], wilds: Tile[], indicator: Tile, wrap: boolean): Tile[] | null {
  const okey = okeyOf(indicator);
  const items = sorted
    .map((t) => {
      const n = tileFace(t, okey).n;
      // Wrap serisinde SADECE 1 sayısı 14 (13'ten sonraki taş) olabilir! 2 ASLA gelemez!
      return { t, n: wrap && n === 1 ? 14 : n };
    })
    .filter((item) => !wrap || item.n >= 10) // Wrap serisinde sadece 10, 11, 12, 13, 14(1)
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
    // Wrap serisiyse son taş mutlaka 14 (1) ve grup içinde 13 veya wild olmalı
    if (wrap && (last !== 14 || acc.length < 3)) {
      continue;
    }
    if (acc.length >= 3 && (!best || acc.length > best.length)) {
      best = acc;
    }
  }
  return best;
}

export function sortHand(hand: Tile[], indicator: Tile, mode: 'color' | 'number'): Tile[] {
  const okey = okeyOf(indicator);
  return [...hand].sort((a, b) => {
    const fa = tileFace(a, okey);
    const fb = tileFace(b, okey);
    if (mode === 'number') return fa.n - fb.n || fa.color.localeCompare(fb.color);
    const order = ['yellow', 'red', 'black', 'blue'];
    return order.indexOf(fa.color) - order.indexOf(fb.color) || fa.n - fb.n;
  });
}
