import { findAutoMelds } from './melds';
import type { Tile } from './tiles';

export const RACK_SLOTS = 32;

export function emptyRack(): (string | null)[] {
  return Array.from({ length: RACK_SLOTS }, () => null);
}

export function syncRack(prev: (string | null)[], hand: Tile[]): (string | null)[] {
  const ids = new Set(hand.map((t) => t.id));
  const next = prev.map((id) => (id && ids.has(id) ? id : null));
  const have = new Set(next.filter(Boolean));
  const incoming = hand.filter((t) => !have.has(t.id));
  if (have.size === 0) {
    incoming.forEach((t, i) => {
      if (i < RACK_SLOTS) next[i] = t.id;
    });
    return next;
  }
  for (const tile of incoming) {
    const at = next.findIndex((id) => id == null);
    if (at >= 0) next[at] = tile.id;
  }
  return next;
}

export function packRack(hand: Tile[], indicator: Tile, mode: 'series' | 'pairs'): (string | null)[] {
  const next = emptyRack();
  const groups = findAutoMelds(hand, indicator, mode);
  const used = new Set(groups.flat().map((t) => t.id));
  let i = 0;
  for (const group of groups) {
    for (const tile of group) {
      if (i < RACK_SLOTS) next[i++] = tile.id;
    }
    i += 1;
  }
  for (const tile of hand) {
    if (used.has(tile.id) || i >= RACK_SLOTS) continue;
    next[i++] = tile.id;
  }
  return next;
}

export function moveOnRack(slots: (string | null)[], from: number, to: number): (string | null)[] {
  if (from === to || from < 0 || to < 0 || from >= slots.length || to >= slots.length) return slots;
  const next = [...slots];
  const id = next[from];
  if (!id) return slots;
  next[from] = null;
  if (next[to]) {
    next[from] = next[to];
    next[to] = id;
  } else {
    next[to] = id;
  }
  return next;
}

export function rackGroups(slots: (string | null)[], hand: Tile[]): Tile[][] {
  const byId = new Map(hand.map((t) => [t.id, t]));
  const groups: Tile[][] = [];
  let cur: Tile[] = [];
  for (const id of slots) {
    const tile = id ? byId.get(id) : null;
    if (tile) cur.push(tile);
    else if (cur.length) {
      groups.push(cur);
      cur = [];
    }
  }
  if (cur.length) groups.push(cur);
  return groups;
}
