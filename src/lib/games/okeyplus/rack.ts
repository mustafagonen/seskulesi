import { findAutoMelds, sortHand } from './melds';
import type { Tile } from './tiles';

/** 101 Okey Plus Istaka Slot Sayısı: 2 Kat x 13 Slot = 26 Slot */
export const RACK_SLOTS = 26;
export const ROW_SLOTS = 13;

export function emptyRack(): (string | null)[] {
  return Array.from({ length: RACK_SLOTS }, () => null);
}

/** Eldeki değişikliği rafa yansıt: yeni gelenler ilk boş slota yerleşir */
export function syncRack(prev: (string | null)[], hand: Tile[], indicator?: Tile | null): (string | null)[] {
  const ids = new Set(hand.map((t) => t.id));
  const next = prev.length === RACK_SLOTS
    ? prev.map((id) => (id && ids.has(id) ? id : null))
    : emptyRack();

  const have = new Set(next.filter(Boolean));
  const incoming = hand.filter((t) => !have.has(t.id));

  // İlk dağıtım anı: Herkes için direkt SERİ DİZ ile başla!
  if (have.size === 0 && hand.length > 0) {
    if (indicator) {
      return packRack(hand, indicator, 'series');
    }
    incoming.forEach((t, i) => {
      if (i < RACK_SLOTS) next[i] = t.id;
    });
    return next;
  }
  for (const tile of incoming) {
    const last = next.reduce((acc, id, i) => (id ? i : acc), -1);
    const after = last + 1;
    const at = after < next.length && next[after] == null
      ? after
      : next.findIndex((id) => id == null);
    if (at >= 0) next[at] = tile.id;
  }
  return next;
}

/** Otomatik grupla ve rafı sırala (Seri veya Çift) */
export function packRack(hand: Tile[], indicator: Tile, mode: 'series' | 'pairs'): (string | null)[] {
  const next = emptyRack();
  const groups = findAutoMelds(hand, indicator, mode);
  const used = new Set(groups.flat().map((t) => t.id));

  let currentSlot = 0;

  for (const group of groups) {
    const isTopRow = currentSlot < ROW_SLOTS;
    const rowEnd = isTopRow ? ROW_SLOTS : RACK_SLOTS;
    const remainingInRow = rowEnd - currentSlot;

    // Eğer grup bu sıraya sığmıyorsa alt sıraya atla (böylece per iki kata bölünmez)
    if (group.length > remainingInRow) {
      if (isTopRow) {
        currentSlot = ROW_SLOTS;
      } else {
        break; // Alt sıraya da sığmıyorsa yer kalmadı
      }
    }

    // Grubu ardışık yerleştir
    for (const tile of group) {
      if (currentSlot < RACK_SLOTS) {
        next[currentSlot++] = tile.id;
      }
    }

    // HER PERDEN SONRA KESİNLİKLE 1 BOŞLUK BIRAK
    if (currentSlot < ROW_SLOTS) {
      currentSlot += 1;
    } else if (currentSlot < RACK_SLOTS) {
      currentSlot += 1;
    }
  }

  // Gruplanmayan (artan / tek) taşlar
  const unplaced = sortHand(
    hand.filter((t) => !used.has(t.id)),
    indicator,
    'color'
  );

  if (unplaced.length > 0) {
    // Eğer tüm perler üst sıraya sığdıysa, tek taşları alt sıranın başından (slot 13) başlat!
    // Böylece üst sıra tamamen net ve aralıklı perler, alt sıra tek taşlar olur.
    let p = currentSlot <= ROW_SLOTS ? ROW_SLOTS : currentSlot;
    
    // Eğer alt sırada zaten bir per varsa, onunla tek taşlar arasına da 1 boşluk koy
    if (p > ROW_SLOTS && p < RACK_SLOTS && next[p - 1] !== null) {
      p += 1;
    }

    for (const tile of unplaced) {
      while (p < RACK_SLOTS && next[p] !== null) {
        p++;
      }
      if (p < RACK_SLOTS) {
        next[p++] = tile.id;
      } else {
        const firstFree = next.findIndex((id) => id === null);
        if (firstFree >= 0) next[firstFree] = tile.id;
      }
    }
  }

  return next;
}

/** İki slot arasında taş taşı ya da yer değiştir (Takas / Taşıma) */
export function moveOnRack(slots: (string | null)[], from: number, to: number): (string | null)[] {
  if (from === to || from < 0 || to < 0 || from >= slots.length || to >= slots.length) return slots;
  const next = [...slots];
  const sourceId = next[from];
  if (!sourceId) return slots;

  const targetId = next[to];
  next[to] = sourceId;
  next[from] = targetId; // Eğer hedef boşsa null olur, doluysa takas olur!

  return next;
}

/** Raftaki boşluklar per gruplarını belirler */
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
