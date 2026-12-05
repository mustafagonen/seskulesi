import { adminDb } from '@/lib/firebase-admin';
import { GameError, ID_RE, noteQuota, quotaHot } from '@/lib/games/kule101/server';
import { fromDoc } from './doc';
import { applyAction, seatOf, settle, waitingMatch } from './engine';
import type { BotLevel, LinkupAction, LinkupMode, LinkupState } from './types';

/**
 * LinkUp maçları `rooms/{roomId}/linkup/{matchId}` altında tek belge olarak durur.
 * Gizli bilgi yoktur; her yazma sunucuda, bir Firestore işlemi içinde yapılır.
 */
export { GameError, ID_RE };

const MAX_MATCHES = 8;

function db() {
  if (!adminDb) throw new GameError('Sunucu Firebase yapılandırması eksik.', 503);
  return adminDb;
}

const col = (roomId: string) => db().collection('rooms').doc(roomId).collection('linkup');

export interface LinkupDoc {
  gameId: 'linkup';
  version: number;
  phase: LinkupState['phase'];
  hostId: string;
  payload: string;
}

export function toDoc(state: LinkupState): LinkupDoc {
  return { gameId: 'linkup', version: state.version, phase: state.phase, hostId: state.hostId, payload: JSON.stringify(state) };
}

export { fromDoc };

export async function createMatch(roomId: string, userId: string, name: string) {
  const snap = await col(roomId).get();
  for (const d of snap.docs) {
    const st = fromDoc(d.data());
    if (st && st.seats.some((s) => s.type === 'human' && s.userId === userId)) return { matchId: d.id, existing: true };
  }
  if (snap.size >= MAX_MATCHES) throw new GameError('Bu odada çok fazla maç var.');
  const ref = col(roomId).doc();
  await ref.set(toDoc(waitingMatch(userId, name)));
  return { matchId: ref.id, existing: false };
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
  return db().runTransaction(async (tx) => {
    const ref = col(roomId).doc(matchId);
    const snap = await tx.get(ref);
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
    if (next.version === state.version) return { state, advanced: false, serverNow: now };
    if (!next.seats.some((s) => s.type === 'human')) {
      tx.delete(ref);
      return { state: null, advanced: true, removed: true, serverNow: now };
    }
    tx.set(ref, toDoc(next));
    return { state: next, advanced: true, serverNow: now };
  });
}

const sweptAt = new Map<string, number>();

function matchIdle(data: FirebaseFirestore.DocumentData | undefined, updatedAt: number, now: number) {
  const state = data ? fromDoc(data) : null;
  if (!state) return false;
  const human = state.seats.some((s) => s.type === 'human');
  if (state.phase === 'lobby') return human && now - updatedAt <= 15 * 60_000;
  if (state.phase === 'finished') return human && now - updatedAt <= 45_000;
  const due = state.phase === 'roundEnd' ? state.nextAt : state.deadline;
  const abandoned = !human || now - due > 15_000;
  return !abandoned && due - now > 300 && !(state.plan && now >= state.plan.at);
}

export async function sweepMatches(roomId: string) {
  const now = Date.now();
  if (quotaHot()) return;
  if (now - (sweptAt.get(roomId) ?? 0) < 3_000) return;
  sweptAt.set(roomId, now);
  let snap;
  try {
    snap = await col(roomId).get();
  } catch (err) {
    if (noteQuota(err)) return;
    throw err;
  }
  for (const doc of snap.docs) {
    if (matchIdle(doc.data(), doc.updateTime?.toMillis() ?? 0, Date.now())) continue;
    try {
      await db().runTransaction(async (tx) => {
        const ref = col(roomId).doc(doc.id);
        const fresh = await tx.get(ref);
        const state = fresh.exists ? fromDoc(fresh.data()) : null;
        if (!state) return;
        const updatedAt = fresh.updateTime?.toMillis() ?? 0;
        const result = settle(state, Date.now(), updatedAt);
        if (result === 'keep') return;
        if (result === 'drop') tx.delete(ref);
        else tx.set(ref, toDoc(result));
      });
    } catch (err) {
      if (noteQuota(err)) return;
      console.error('linkup süpürülemedi', doc.id, err);
    }
  }
}

export async function deleteRoomMatches(roomId: string) {
  const snap = await col(roomId).get();
  if (snap.empty) return 0;
  const batch = db().batch();
  snap.docs.forEach((doc) => batch.delete(doc.ref));
  await batch.commit();
  return snap.size;
}

export async function dissolveMatch(roomId: string, matchId: string, userId: string) {
  await db().runTransaction(async (tx) => {
    const ref = col(roomId).doc(matchId);
    const snap = await tx.get(ref);
    const state = snap.exists ? fromDoc(snap.data()) : null;
    if (!state) return;
    const seated = seatOf(state, userId) >= 0;
    if (state.hostId !== userId && !(seated && state.phase === 'finished')) {
      throw new GameError('Maçı sadece kuran kaldırabilir.', 403);
    }
    tx.delete(ref);
  });
}
