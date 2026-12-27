import { dropTable, GameError, gameDb, ID_RE, newTableId, saveTable, storedTables, tableRef } from '@/lib/games/live';
import type { LivePacket } from '@/lib/games/live-types';
import { fromDoc } from './doc';
import { applyAction, seatOf, settle, waitingMatch } from './engine';
import type { BotLevel, LinkupAction, LinkupMode, LinkupState } from './types';

/**
 * LinkUp maçları `gameSecrets/linkup__{roomId}__{matchId}` altında tek belge olarak durur.
 * Gizli bilgi yoktur; her yazma sunucuda, bir Firestore işlemi içinde yapılır.
 */
export { GameError, ID_RE };

const MAX_MATCHES = 8;

const refOf = (roomId: string, matchId: string) => tableRef('linkup', roomId, matchId);

export type LinkupDoc = {
  gameId: 'linkup';
  version: number;
  phase: LinkupState['phase'];
  hostId: string;
  payload: string;
};

export function toDoc(state: LinkupState): LinkupDoc {
  return { gameId: 'linkup', version: state.version, phase: state.phase, hostId: state.hostId, payload: JSON.stringify(state) };
}

export { fromDoc };

/** Odadakilerin göreceği belge (LinkUp'ta gizli bilgi yoktur). */
export const publicDoc = (data: FirebaseFirestore.DocumentData) => {
  const state = fromDoc(data);
  return state ? toDoc(state) : null;
};

const write = (tx: FirebaseFirestore.Transaction | FirebaseFirestore.WriteBatch, roomId: string, matchId: string, state: LinkupState, prev?: FirebaseFirestore.DocumentData) =>
  saveTable(tx, 'linkup', roomId, matchId, toDoc(state), toDoc(state), prev);

export async function createMatch(roomId: string, userId: string, name: string) {
  const open = await storedTables(roomId, 'linkup');
  for (const { tableId, data } of open) {
    const st = fromDoc(data);
    if (st && seatOf(st, userId) >= 0) return { matchId: tableId, existing: true, packet: null };
  }
  if (open.length >= MAX_MATCHES) throw new GameError('Bu odada çok fazla maç var.');
  const matchId = newTableId();
  const batch = gameDb().batch();
  const packet = write(batch, roomId, matchId, waitingMatch(userId, name));
  await batch.commit();
  return { matchId, existing: false, packet };
}

const MODES: LinkupMode[] = ['classic', 'career', 'country', 'reverse'];

function sanitize(raw: Record<string, unknown>, userId: string, name: string): LinkupAction {
  switch (raw.type) {
    case 'join': return { type: 'join', name };
    case 'sit': {
      const seat = Number(raw.seat);
      if (seat !== 0 && seat !== 1) throw new GameError('Geçersiz koltuk.');
      return { type: 'sit', name, seat };
    }
    case 'leave': return { type: 'leave', userId };
    case 'hurry': return { type: 'hurry' };
    case 'rematch': return { type: 'rematch' };
    case 'answer': {
      const id = typeof raw.id === 'string' && raw.id.length <= 80 ? raw.id : '';
      if (!id) throw new GameError('Geçersiz cevap.');
      return { type: 'answer', id };
    }
    case 'begin': {
      const mode = MODES.find((m) => m === raw.mode) ?? 'classic';
      const level = ([1, 2, 3].includes(Number(raw.level)) ? Number(raw.level) : 2) as BotLevel;
      return { type: 'begin', mode, level, vsBot: raw.vsBot !== false };
    }
    default: throw new GameError('Bilinmeyen hamle.');
  }
}

export async function actOnMatch(roomId: string, matchId: string, userId: string, name: string, rawAction: Record<string, unknown>) {
  return gameDb().runTransaction(async (tx) => {
    const snap = await tx.get(refOf(roomId, matchId));
    const state = snap.exists ? fromDoc(snap.data()) : null;
    if (!state) throw new GameError('Maç bulunamadı.', 404);
    const action = sanitize(rawAction, userId, name);
    const now = Date.now();
    if (action.type === 'join' && seatOf(state, userId) < 0 && state.phase !== 'lobby') {
      throw new GameError('Maç başlamış, izleyici olarak katılabilirsin.');
    }
    let next: LinkupState;
    try {
      next = applyAction(state, action, userId, now);
    } catch (e) {
      throw new GameError(e instanceof Error ? e.message : 'Hamle uygulanamadı.');
    }
    if (next.version === state.version) return { state, advanced: false, serverNow: now, packet: null };
    if (!next.seats.some((s) => s.type === 'human')) {
      const packet = dropTable(tx, 'linkup', roomId, matchId, snap.data());
      return { state: null, advanced: true, removed: true, serverNow: now, packet };
    }
    const packet = write(tx, roomId, matchId, next, snap.data());
    return { state: next, advanced: true, serverNow: now, packet };
  });
}

/** Zamanı gelen maçı ilerletir. Dönen paket her durumda maçın son halidir. */
export async function sweepTable(roomId: string, matchId: string): Promise<{ packet: LivePacket; changed: boolean }> {
  return gameDb().runTransaction(async (tx) => {
    const snap = await tx.get(refOf(roomId, matchId));
    const data = snap.data();
    const state = data ? fromDoc(data) : null;
    if (!state) return { packet: dropTable(tx, 'linkup', roomId, matchId, data), changed: true };
    const result = settle(state, Date.now(), snap.updateTime?.toMillis() ?? 0);
    if (result === 'keep') return { packet: { game: 'linkup' as const, tableId: matchId, rev: Number(data?.rev) || 0, doc: toDoc(state) }, changed: false };
    if (result === 'drop') return { packet: dropTable(tx, 'linkup', roomId, matchId, data), changed: true };
    return { packet: write(tx, roomId, matchId, result, data), changed: true };
  });
}

export async function dissolveMatch(roomId: string, matchId: string, userId: string): Promise<LivePacket> {
  return gameDb().runTransaction(async (tx) => {
    const snap = await tx.get(refOf(roomId, matchId));
    const state = snap.exists ? fromDoc(snap.data()) : null;
    if (state) {
      const seated = seatOf(state, userId) >= 0;
      if (state.hostId !== userId && !(seated && state.phase === 'finished')) {
        throw new GameError('Maçı sadece kuran kaldırabilir.', 403);
      }
    }
    return dropTable(tx, 'linkup', roomId, matchId, snap.data());
  });
}
