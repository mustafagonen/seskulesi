import { findAutoMelds, sortHand } from './melds';
import { COLORS, okeyFace, tileFace, type Tile } from './tiles';

/** Istaka: 2 kat × 15 yuva. Perlerin arasında boş yuva kalır. */
export const ROW_SLOTS = 15;
export const RACK_ROWS = 2;
export const RACK_SLOTS = ROW_SLOTS * RACK_ROWS;

export type Rack = (string | null)[];

export function emptyRack(): Rack {
  return Array.from({ length: RACK_SLOTS }, () => null);
}

/** Eldeki değişikliği rafa yansıt: yeni gelenler en son taşın ardına, yoksa ilk boş yuvaya girer. */
export function syncRack(prev: Rack, hand: Tile[], indicator?: Tile | null): Rack {
  const ids = new Set(hand.map((t) => t.id));
  const next = prev.length === RACK_SLOTS ? prev.map((id) => (id && ids.has(id) ? id : null)) : emptyRack();
  const have = new Set(next.filter(Boolean));
  const incoming = hand.filter((t) => !have.has(t.id));

  // İlk dağıtım: seri diz
  if (have.size === 0 && hand.length > 0) {
    if (indicator) return packRack(hand, indicator, 'series');
    incoming.forEach((t, i) => {
      if (i < RACK_SLOTS) next[i] = t.id;
    });
    return next;
  }

  for (const tile of incoming) {
    const last = next.reduce((acc, id, i) => (id ? i : acc), -1);
    const after = last + 1;
    // Yeni taş, son taşın yanına; satır sonuna geldiyse alt satırın başına
    const at = after < next.length && next[after] == null ? after : next.findIndex((id) => id == null);
    if (at >= 0) next[at] = tile.id;
  }
  return next;
}

function groupOrder(groups: Tile[][], indicator: Tile, mode: 'series' | 'pairs') {
  const okey = okeyFace(indicator);
  const key = (g: Tile[]) => {
    const real = g.map((t) => tileFace(t, okey)).filter((f) => !f.wild);
    const f = real[0] ?? { color: okey.color, n: okey.n };
    const nums = real.map((r) => r.n);
    return COLORS.indexOf(f.color) * 100 + (mode === 'pairs' ? f.n : Math.min(...(nums.length ? nums : [f.n])));
  };
  return [...groups].sort((a, b) => key(a) - key(b));
}

/**
 * Otomatik dizilim. Her per kendi başına, perler arasında 1 boş yuva bırakılır;
 * per satıra sığmazsa alt satıra geçer, perde olmayan taşlar renk ve sayıya göre sona dizilir.
 */
export function packRack(hand: Tile[], indicator: Tile, mode: 'series' | 'pairs'): Rack {
  const next = emptyRack();
  const groups = groupOrder(findAutoMelds(hand, indicator, mode), indicator, mode);
  const used = new Set(groups.flat().map((t) => t.id));
  const loose = sortHand(hand.filter((t) => !used.has(t.id)), indicator, 'color');

  let cursor = 0;
  const rowOf = (i: number) => Math.floor(i / ROW_SLOTS);
  const rowLeft = (i: number) => (rowOf(i) + 1) * ROW_SLOTS - i;
  const placed = new Set<string>();

  const put = (tile: Tile) => {
    if (cursor < RACK_SLOTS) {
      next[cursor++] = tile.id;
      placed.add(tile.id);
    }
  };

  // Kalan alana göre perlerin hepsi sığacak mı? (gerekirse boşluksuz sıkıştırılır)
  const gapsFit = hand.length + groups.length + (loose.length ? 1 : 0) <= RACK_SLOTS;

  for (const group of groups) {
    if (group.length > rowLeft(cursor) && rowOf(cursor) < RACK_ROWS - 1) cursor = (rowOf(cursor) + 1) * ROW_SLOTS;
    for (const tile of group) put(tile);
    if (gapsFit && cursor < RACK_SLOTS && cursor % ROW_SLOTS !== 0) cursor += 1;
  }

  if (loose.length) {
    // Perlerle serbest taşlar arasında da bir boşluk bırak
    if (cursor % ROW_SLOTS !== 0 && groups.length && gapsFit) {
      const room = rowLeft(cursor);
      if (room < loose.length && rowOf(cursor) < RACK_ROWS - 1 && loose.length <= ROW_SLOTS) {
        cursor = (rowOf(cursor) + 1) * ROW_SLOTS;
      }
    }
    for (const tile of loose) {
      while (cursor < RACK_SLOTS && next[cursor] !== null) cursor++;
      put(tile);
    }
  }

  // Sığmayan olursa ilk boş yuvalara koy
  for (const tile of hand) {
    if (placed.has(tile.id)) continue;
    const free = next.findIndex((id) => id === null);
    if (free >= 0) {
      next[free] = tile.id;
      placed.add(tile.id);
    }
  }
  return next;
}

/** İki yuva arasında taş taşı; hedef doluysa yer değiştirir. */
/**
 * Taşı `to` yuvasına bırakır. Hedef yuva boşsa taş oraya konur; doluysa taş araya
 * girer ve aradaki taşlar en yakın boşluğa doğru kayar (yer değiştirme yok).
 * Aynı satırda boşluk yoksa diğer satıra taşar.
 */
export function moveOnRack(slots: Rack, from: number, to: number): Rack {
  if (from === to || from < 0 || to < 0 || from >= slots.length || to >= slots.length) return slots;
  const source = slots[from];
  if (!source) return slots;
  const next = [...slots];
  next[from] = null;
  if (!next[to]) {
    next[to] = source;
    return next;
  }
  // Önce tercih edilen yön: kaynağın bulunduğu taraf; olmazsa diğer yön.
  const dirs = from > to ? [1, -1] : [-1, 1];
  for (const dir of dirs) {
    let gap = to;
    while (gap >= 0 && gap < next.length && next[gap]) gap += dir;
    if (gap < 0 || gap >= next.length) continue;
    // [to .. gap) bir adım `dir` yönünde kayar
    for (let i = gap; i !== to; i -= dir) next[i] = next[i - dir];
    next[to] = source;
    return next;
  }
  return slots;
}

/** Raftaki boşluklar per gruplarını belirler. Satır sonu da bir ayraçtır. */
export function rackGroups(slots: Rack, hand: Tile[]): Tile[][] {
  const byId = new Map(hand.map((t) => [t.id, t]));
  const groups: Tile[][] = [];
  for (let row = 0; row < RACK_ROWS; row++) {
    let cur: Tile[] = [];
    for (let i = row * ROW_SLOTS; i < (row + 1) * ROW_SLOTS; i++) {
      const id = slots[i];
      const tile = id ? byId.get(id) : null;
      if (tile) cur.push(tile);
      else if (cur.length) {
        groups.push(cur);
        cur = [];
      }
    }
    if (cur.length) groups.push(cur);
  }
  return groups;
}
