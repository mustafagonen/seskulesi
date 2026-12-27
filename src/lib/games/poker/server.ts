import { dropTable, GameError, gameDb, ID_RE, newTableId, quotaHot, saveTable, storedTables, tableRef } from '@/lib/games/live';
import type { LivePacket } from '@/lib/games/live-types';
import { fromDoc, toDoc } from './doc';
import { applyAction, humanCount, publicView, redact, seatOf, settle, waitingTable } from './engine';
import type { PokerAction, PokerMode, PokerState } from './types';

/**
 * Poker masaları:
 *  - Tam durum (eller dahil) `gameSecrets/poker__{roomId}__{tableId}` içinde durur.
 *  - Odadakilere yalnızca elleri kapalı (-1) görünüm gönderilir (`live.ts`).
 *  - Her hamle bir Firestore işlemi içinde uygulanır.
 */
export { GameError, ID_RE };

const MAX_TABLES = 8;

const refOf = (roomId: string, tableId: string) => tableRef('poker', roomId, tableId);

/** Odadakilerin göreceği belge. */
export const publicDoc = (data: FirebaseFirestore.DocumentData) => {
  const state = fromDoc(data);
  return state ? toDoc(redact(state)) : null;
};

const write = (tx: FirebaseFirestore.Transaction | FirebaseFirestore.WriteBatch, roomId: string, tableId: string, state: PokerState, prev?: FirebaseFirestore.DocumentData) =>
  saveTable(tx, 'poker', roomId, tableId, toDoc(state), toDoc(redact(state)), prev);

export async function createTable(roomId: string, userId: string, name: string) {
  let active = 0;
  for (const { tableId, data } of await storedTables(roomId, 'poker')) {
    const st = fromDoc(data);
    if (!st) continue;
    if (humanCount(st)) active++;
    if (seatOf(st, userId) >= 0) return { tableId, existing: true, state: publicView(st, userId), packet: null };
  }
  if (active >= MAX_TABLES) throw new GameError('Bu odada çok fazla masa var. Bir masayı dağıt.');
  const tableId = newTableId();
  const state = waitingTable(userId, name);
  const batch = gameDb().batch();
  const packet = write(batch, roomId, tableId, state);
  await batch.commit();
  return { tableId, existing: false, state: publicView(state, userId), packet };
}

const MODES: PokerMode[] = ['cash', 'tournament'];
const KINDS = ['fold', 'check', 'call', 'raise', 'allin'] as const;

function sanitize(raw: Record<string, unknown>, userId: string, name: string): PokerAction {
  switch (raw.type) {
    case 'join': return { type: 'join', name };
    case 'sit': {
      const n = Number(raw.seat);
      return Number.isInteger(n) && n >= 0 && n < 6 ? { type: 'sit', name, seat: n } : { type: 'sit', name };
    }
    case 'leave': return { type: 'leave', userId };
    case 'begin': {
      const mode = MODES.find((m) => m === raw.mode) ?? 'cash';
      const size = Number(raw.size);
      return { type: 'begin', mode, size: Number.isInteger(size) && size >= 2 && size <= 6 ? size : 6, fillBots: raw.fillBots !== false };
    }
    case 'move': {
      const kind = KINDS.find((k) => k === raw.kind);
      if (!kind) throw new GameError('Geçersiz hamle.');
      if (kind !== 'raise') return { type: 'move', kind };
      const to = Number(raw.to);
      if (!Number.isFinite(to) || to <= 0 || to > 1e9) throw new GameError('Geçersiz miktar.');
      return { type: 'move', kind, to: Math.floor(to) };
    }
    case 'show': return { type: 'show' };
    case 'rematch': return { type: 'rematch' };
    case 'resume': return { type: 'resume' };
    case 'hurry': return { type: 'hurry' };
    default: throw new GameError('Bilinmeyen hamle.');
  }
}

export async function actOnTable(roomId: string, tableId: string, userId: string, name: string, raw: Record<string, unknown>) {
  return gameDb().runTransaction(async (tx) => {
    const ssnap = await tx.get(refOf(roomId, tableId));
    const state = ssnap.exists ? fromDoc(ssnap.data()) : null;
    if (!state) throw new GameError('Masa bulunamadı.', 404);
    const action = sanitize(raw, userId, name);
    const now = Date.now();
    let next: PokerState;
    try {
      next = applyAction(state, action, userId, now);
    } catch (e) {
      throw new GameError(e instanceof Error ? e.message : 'Hamle uygulanamadı.');
    }
    if (next.version === state.version) return { state: publicView(state, userId), advanced: false, serverNow: now, packet: null };
    if (!humanCount(next)) {
      const packet = dropTable(tx, 'poker', roomId, tableId, ssnap.data());
      return { state: null, advanced: true, removed: true, serverNow: now, packet };
    }
    const packet = write(tx, roomId, tableId, next, ssnap.data());
    return { state: publicView(next, userId), advanced: true, serverNow: now, packet };
  });
}

export async function viewTable(roomId: string, tableId: string, userId: string) {
  if (quotaHot()) throw new GameError('Sunucu biraz yoğun. Bir an sonra açılır.', 429);
  const snap = await refOf(roomId, tableId).get();
  const state = snap.exists ? fromDoc(snap.data()) : null;
  if (!state) throw new GameError('Masa bulunamadı.', 404);
  return publicView(state, userId);
}

export async function dissolveTable(roomId: string, tableId: string, userId: string): Promise<LivePacket> {
  return gameDb().runTransaction(async (tx) => {
    const snap = await tx.get(refOf(roomId, tableId));
    const state = snap.exists ? fromDoc(snap.data()) : null;
    if (!state) return dropTable(tx, 'poker', roomId, tableId, snap.data());
    const seated = seatOf(state, userId) >= 0;
    if (state.hostId !== userId && !(seated && state.phase === 'finished')) throw new GameError('Masayı sadece kuran kaldırabilir.', 403);
    return dropTable(tx, 'poker', roomId, tableId, snap.data());
  });
}

/** Zamanı gelen masayı ilerletir. Dönen paket her durumda masanın son halidir. */
export async function sweepTable(roomId: string, tableId: string): Promise<{ packet: LivePacket; changed: boolean }> {
  return gameDb().runTransaction(async (tx) => {
    const snap = await tx.get(refOf(roomId, tableId));
    const data = snap.data();
    const state = data ? fromDoc(data) : null;
    if (!state) return { packet: dropTable(tx, 'poker', roomId, tableId, data), changed: true };
    const result = settle(state, Date.now(), snap.updateTime?.toMillis() ?? 0);
    if (result === 'keep') return { packet: { game: 'poker' as const, tableId, rev: Number(data?.rev) || 0, doc: toDoc(redact(state)) }, changed: false };
    if (result === 'drop') return { packet: dropTable(tx, 'poker', roomId, tableId, data), changed: true };
    return { packet: write(tx, roomId, tableId, result, data), changed: true };
  });
}
