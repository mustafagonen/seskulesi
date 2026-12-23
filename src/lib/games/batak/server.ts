import { adminDb } from '@/lib/firebase-admin';
import { GameError, ID_RE, noteQuota, quotaHot } from '@/lib/games/kule101/server';
import { fromDoc, toDoc } from './doc';
import { applyAction, humanCount, publicView, redact, seatOf, settle, waitingTable } from './engine';
import type { BatakAction, BatakMode, BatakState, Suit } from './types';

/**
 * Batak masaları:
 *  - Tam durum (eller dahil) yalnızca `gameSecrets/batak__{roomId}__{tableId}` içinde durur.
 *  - Herkese açık belge `rooms/{roomId}/batak/{tableId}` içinde eller kapalıdır (-1).
 *  - Her hamle bir Firestore işlemi içinde uygulanır.
 */
export { GameError, ID_RE };

const MAX_TABLES = 8;

function db() {
  if (!adminDb) throw new GameError('Sunucu Firebase yapılandırması eksik.', 503);
  return adminDb;
}
const pubCol = (roomId: string) => db().collection('rooms').doc(roomId).collection('batak');
const secretRef = (roomId: string, tableId: string) => db().collection('gameSecrets').doc(`batak__${roomId}__${tableId}`);

function write(tx: FirebaseFirestore.Transaction, roomId: string, tableId: string, state: BatakState) {
  tx.set(secretRef(roomId, tableId), toDoc(state));
  tx.set(pubCol(roomId).doc(tableId), toDoc(redact(state)));
}
function remove(tx: FirebaseFirestore.Transaction, roomId: string, tableId: string) {
  tx.delete(secretRef(roomId, tableId));
  tx.delete(pubCol(roomId).doc(tableId));
}

export async function createTable(roomId: string, userId: string, name: string) {
  const snap = await pubCol(roomId).get();
  let active = 0;
  for (const d of snap.docs) {
    const st = fromDoc(d.data());
    if (!st) continue;
    if (humanCount(st)) active++;
    if (seatOf(st, userId) >= 0) {
      const sec = await secretRef(roomId, d.id).get();
      const full = sec.exists ? fromDoc(sec.data()) : null;
      return { tableId: d.id, existing: true, state: publicView(full ?? st, userId) };
    }
  }
  if (active >= MAX_TABLES) throw new GameError('Bu odada çok fazla masa var. Bir masayı dağıt.');
  const ref = pubCol(roomId).doc();
  const state = waitingTable(userId, name);
  const batch = db().batch();
  batch.set(secretRef(roomId, ref.id), toDoc(state));
  batch.set(ref, toDoc(redact(state)));
  await batch.commit();
  return { tableId: ref.id, existing: false, state: publicView(state, userId) };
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
  return db().runTransaction(async (tx) => {
    const ssnap = await tx.get(secretRef(roomId, tableId));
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
    if (next.version === state.version) return { state: publicView(state, userId), advanced: false, serverNow: now };
    if (!humanCount(next)) {
      remove(tx, roomId, tableId);
      return { state: null, advanced: true, removed: true, serverNow: now };
    }
    write(tx, roomId, tableId, next);
    return { state: publicView(next, userId), advanced: true, serverNow: now };
  });
}

export async function viewTable(roomId: string, tableId: string, userId: string) {
  if (quotaHot()) throw new GameError('Sunucu biraz yoğun. Bir an sonra açılır.', 429);
  const snap = await secretRef(roomId, tableId).get();
  const state = snap.exists ? fromDoc(snap.data()) : null;
  if (!state) throw new GameError('Masa bulunamadı.', 404);
  return publicView(state, userId);
}

export async function dissolveTable(roomId: string, tableId: string, userId: string) {
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(secretRef(roomId, tableId));
    const state = snap.exists ? fromDoc(snap.data()) : null;
    if (!state) { tx.delete(pubCol(roomId).doc(tableId)); return; }
    const seated = seatOf(state, userId) >= 0;
    if (state.hostId !== userId && !(seated && state.phase === 'finished')) throw new GameError('Masayı sadece kuran kaldırabilir.', 403);
    remove(tx, roomId, tableId);
  });
}

const sweptAt = new Map<string, number>();

function idleOk(data: FirebaseFirestore.DocumentData | undefined, updatedAt: number, now: number) {
  const st = data ? fromDoc(data) : null;
  if (!st) return false;
  if (!humanCount(st)) return false;
  if (st.phase === 'lobby') return now - updatedAt <= 15 * 60_000;
  if (st.phase === 'finished') return now - updatedAt <= 60_000;
  const due = st.phase === 'trickEnd' || st.phase === 'handEnd' ? st.nextAt : (st.botAt || st.deadline);
  if (!due) return false;
  return now - due <= 15_000 && due - now > 300;
}

export async function sweepBatak(roomId: string) {
  const now = Date.now();
  if (quotaHot()) return;
  if (now - (sweptAt.get(roomId) ?? 0) < 3_000) return;
  sweptAt.set(roomId, now);
  let snap;
  try { snap = await pubCol(roomId).get(); } catch (err) { if (noteQuota(err)) return; throw err; }
  for (const doc of snap.docs) {
    if (quotaHot()) return;
    if (idleOk(doc.data(), doc.updateTime?.toMillis() ?? 0, Date.now())) continue;
    try {
      await db().runTransaction(async (tx) => {
        const sref = secretRef(roomId, doc.id);
        const ss = await tx.get(sref);
        const state = ss.exists ? fromDoc(ss.data()) : null;
        if (!state) { tx.delete(pubCol(roomId).doc(doc.id)); if (ss.exists) tx.delete(sref); return; }
        const result = settle(state, Date.now(), ss.updateTime?.toMillis() ?? 0);
        if (result === 'keep') return;
        if (result === 'drop') remove(tx, roomId, doc.id);
        else write(tx, roomId, doc.id, result);
      });
    } catch (err) {
      if (noteQuota(err)) return;
      console.error('batak süpürülemedi', doc.id, err);
    }
  }
}

export async function deleteRoomBatak(roomId: string) {
  const snap = await pubCol(roomId).select().get();
  if (snap.empty) return 0;
  const batch = db().batch();
  for (const d of snap.docs) { batch.delete(d.ref); batch.delete(secretRef(roomId, d.id)); }
  await batch.commit();
  return snap.size;
}
