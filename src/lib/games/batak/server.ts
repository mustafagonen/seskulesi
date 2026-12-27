import { dropTable, GameError, gameDb, ID_RE, newTableId, quotaHot, saveTable, storedTables, tableRef } from '@/lib/games/live';
import type { LivePacket } from '@/lib/games/live-types';
import { fromDoc, toDoc } from './doc';
import { applyAction, humanCount, publicView, redact, seatOf, settle, waitingTable } from './engine';
import type { BatakAction, BatakMode, BatakState, Suit } from './types';

/**
 * Batak masaları:
 *  - Tam durum (eller dahil) `gameSecrets/batak__{roomId}__{tableId}` içinde durur.
 *  - Odadakilere yalnızca elleri kapalı (-1) görünüm gönderilir (`live.ts`).
 *  - Her hamle bir Firestore işlemi içinde uygulanır.
 */
export { GameError, ID_RE };

const MAX_TABLES = 8;

const refOf = (roomId: string, tableId: string) => tableRef('batak', roomId, tableId);

/** Odadakilerin göreceği belge. */
export const publicDoc = (data: FirebaseFirestore.DocumentData) => {
  const state = fromDoc(data);
  return state ? toDoc(redact(state)) : null;
};

const write = (tx: FirebaseFirestore.Transaction | FirebaseFirestore.WriteBatch, roomId: string, tableId: string, state: BatakState, prev?: FirebaseFirestore.DocumentData) =>
  saveTable(tx, 'batak', roomId, tableId, toDoc(state), toDoc(redact(state)), prev);

export async function createTable(roomId: string, userId: string, name: string) {
  let active = 0;
  for (const { tableId, data } of await storedTables(roomId, 'batak')) {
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

const MODES: BatakMode[] = ['single', 'team'];

function sanitize(raw: Record<string, unknown>, userId: string, name: string): BatakAction {
  switch (raw.type) {
    case 'join': return { type: 'join', name };
    case 'sit': {
      const n = Number(raw.seat);
      return Number.isInteger(n) && n >= 0 && n < 4 ? { type: 'sit', name, seat: n } : { type: 'sit', name };
    }
    case 'leave': return { type: 'leave', userId };
    case 'begin': {
      const mode = MODES.find((m) => m === raw.mode) ?? 'single';
      const rounds = [3, 5, 7, 9, 11].includes(Number(raw.rounds)) ? Number(raw.rounds) : 5;
      return { type: 'begin', mode, rounds, fillBots: raw.fillBots !== false };
    }
    case 'bid': {
      const a = Number(raw.amount);
      if (!Number.isInteger(a) || a < 0 || a > 13) throw new GameError('Geçersiz ihale.');
      return { type: 'bid', amount: a };
    }
    case 'trump': {
      const s = Number(raw.suit);
      if (![0, 1, 2, 3].includes(s)) throw new GameError('Geçersiz koz.');
      return { type: 'trump', suit: s as Suit };
    }
    case 'play': {
      const c = Number(raw.card);
      if (!Number.isInteger(c) || c < 0 || c > 51) throw new GameError('Geçersiz kart.');
      return { type: 'play', card: c };
    }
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
    let next: BatakState;
    try {
      next = applyAction(state, action, userId, now);
    } catch (e) {
      throw new GameError(e instanceof Error ? e.message : 'Hamle uygulanamadı.');
    }
    if (next.version === state.version) return { state: publicView(state, userId), advanced: false, serverNow: now, packet: null };
    if (!humanCount(next)) {
      const packet = dropTable(tx, 'batak', roomId, tableId, ssnap.data());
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
    if (!state) return dropTable(tx, 'batak', roomId, tableId, snap.data());
    const seated = seatOf(state, userId) >= 0;
    if (state.hostId !== userId && !(seated && state.phase === 'finished')) throw new GameError('Masayı sadece kuran kaldırabilir.', 403);
    return dropTable(tx, 'batak', roomId, tableId, snap.data());
  });
}

/** Zamanı gelen masayı ilerletir. Dönen paket her durumda masanın son halidir. */
export async function sweepTable(roomId: string, tableId: string): Promise<{ packet: LivePacket; changed: boolean }> {
  return gameDb().runTransaction(async (tx) => {
    const snap = await tx.get(refOf(roomId, tableId));
    const data = snap.data();
    const state = data ? fromDoc(data) : null;
    if (!state) return { packet: dropTable(tx, 'batak', roomId, tableId, data), changed: true };
    const result = settle(state, Date.now(), snap.updateTime?.toMillis() ?? 0);
    if (result === 'keep') return { packet: { game: 'batak' as const, tableId, rev: Number(data?.rev) || 0, doc: toDoc(redact(state)) }, changed: false };
    if (result === 'drop') return { packet: dropTable(tx, 'batak', roomId, tableId, data), changed: true };
    return { packet: write(tx, roomId, tableId, result, data), changed: true };
  });
}
