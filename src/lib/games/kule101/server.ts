import { adminDb } from '@/lib/firebase-admin';
import { tick } from './bot';
import { applyAction, publicView, redact, seatOf, waitingTable } from './engine';
import { fromGameDoc, toGameDoc } from './persist';
import type { Tile } from './tiles';
import type { Kule101Action, Kule101State } from './types';

/**
 * Sunucu otoriteli masa yönetimi.
 *  - Tam durum (eller + yer) sadece `gameSecrets` koleksiyonunda durur.
 *  - Herkese açık belge `rooms/{roomId}/minigames/{tableId}` içinde eller ve yer gizlidir.
 *  - Her hamle bir Firestore işlemi (transaction) içinde uygulanır; böylece iki hamle
 *    aynı anda gelse bile biri diğerinin üstüne yazamaz.
 */

const MAX_TABLES = 8;

export class GameError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

function db() {
  if (!adminDb) throw new GameError('Sunucu Firebase yapılandırması eksik.', 503);
  return adminDb;
}

const pubCol = (roomId: string) => db().collection('rooms').doc(roomId).collection('minigames');
const secretRef = (roomId: string, tableId: string) => db().collection('gameSecrets').doc(`${roomId}__${tableId}`);

export const ID_RE = /^[A-Za-z0-9_-]{1,80}$/;

function parseSecret(data: FirebaseFirestore.DocumentData | undefined): Kule101State | null {
  return data ? fromGameDoc(data) : null;
}

async function writeBoth(
  tx: FirebaseFirestore.Transaction,
  roomId: string,
  tableId: string,
  state: Kule101State,
) {
  tx.set(secretRef(roomId, tableId), toGameDoc(state));
  tx.set(pubCol(roomId).doc(tableId), toGameDoc(redact(state)));
}

function deleteBoth(tx: FirebaseFirestore.Transaction, roomId: string, tableId: string) {
  tx.delete(secretRef(roomId, tableId));
  tx.delete(pubCol(roomId).doc(tableId));
}

export async function createTable(roomId: string, userId: string, name: string) {
  const snap = await pubCol(roomId).get();
  for (const d of snap.docs) {
    const st = fromGameDoc(d.data());
    if (st && st.seats.some((s) => s.type === 'human' && s.userId === userId)) {
      return { tableId: d.id, existing: true };
    }
  }
  if (snap.size >= MAX_TABLES) throw new GameError('Bu odada çok fazla masa var.');
  const ref = pubCol(roomId).doc();
  const state = waitingTable(userId, name);
  await db().runTransaction(async (tx) => {
    await writeBoth(tx, roomId, ref.id, state);
  });
  return { tableId: ref.id, existing: false };
}

function hasHuman(state: Kule101State) {
  return state.seats.some((s) => s.type === 'human');
}

/** İstemciden gelen taş nesnelerine güvenmeyiz; yalnızca kimliklerini alıp elden çözeriz. */
function resolveGroups(state: Kule101State, userId: string, raw: unknown): Tile[][] {
  const seat = seatOf(state, userId);
  if (seat < 0) throw new GameError('Bu masada yerin yok.');
  if (!Array.isArray(raw) || raw.length > 30) throw new GameError('Geçersiz per listesi.');
  const byId = new Map(state.hands[seat].map((t) => [t.id, t]));
  return raw.map((group) => {
    if (!Array.isArray(group) || group.length > 14) throw new GameError('Geçersiz per.');
    return group.map((item) => {
      const id = typeof item === 'string' ? item : (item as { id?: unknown })?.id;
      const tile = typeof id === 'string' ? byId.get(id) : undefined;
      if (!tile) throw new GameError('Taş elinde değil.');
      return tile;
    });
  });
}

const str = (v: unknown, max = 80) => (typeof v === 'string' && v.length <= max ? v : '');
const seatNo = (v: unknown) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 3) throw new GameError('Geçersiz koltuk.');
  return n;
};

function sanitize(raw: Record<string, unknown>, state: Kule101State, userId: string, name: string): Kule101Action {
  switch (raw.type) {
    case 'start':
    case 'drawPile':
    case 'takeDiscard':
    case 'autoAttach':
    case 'nextHand':
    case 'vacate':
    case 'endMatch':
    case 'reset':
    case 'hurry':
      return { type: raw.type };
    case 'discard':
      return { type: 'discard', tileId: str(raw.tileId) };
    case 'open':
    case 'meld':
      return { type: raw.type, groups: resolveGroups(state, userId, raw.groups) };
    case 'attach':
      return {
        type: 'attach',
        meldOwner: seatNo(raw.meldOwner),
        meldId: str(raw.meldId),
        tileId: str(raw.tileId),
      };
    case 'swap':
      return {
        type: 'swap',
        meldOwner: seatNo(raw.meldOwner),
        meldId: str(raw.meldId),
        tileId: str(raw.tileId),
      };
    case 'join':
    case 'sit':
      return { type: raw.type, name };
    case 'begin':
      return { type: 'begin', fillBots: raw.fillBots !== false };
    case 'leave':
      return { type: 'leave', userId };
    default:
      throw new GameError('Bilinmeyen hamle.');
  }
}

export interface ActResult {
  state: Kule101State | null;
  advanced: boolean;
  removed?: boolean;
  serverNow: number;
}

export async function actOnTable(
  roomId: string,
  tableId: string,
  userId: string,
  name: string,
  rawAction: Record<string, unknown>,
): Promise<ActResult> {
  return db().runTransaction(async (tx) => {
    const sref = secretRef(roomId, tableId);
    const [ssnap, psnap] = await Promise.all([tx.get(sref), tx.get(pubCol(roomId).doc(tableId))]);
    let state = ssnap.exists ? parseSecret(ssnap.data()) : null;
    if (!state && psnap.exists) {
      // Eski biçimde (eller açık) kalmış masayı sunucu durumuna al.
      const legacy = fromGameDoc(psnap.data());
      if (legacy && legacy.hands.every((h) => h.every((t) => t.n > 0 || t.fake))) state = legacy;
    }
    if (!state) throw new GameError('Masa bulunamadı.', 404);

    const action = sanitize(rawAction, state, userId, name);
    const now = Date.now();
    let next: Kule101State;
    try {
      if (action.type === 'hurry') {
        if (seatOf(state, userId) < 0) throw new Error('Bu masada yerin yok.');
        next = tick(state, now);
      } else {
        next = applyAction(state, action, userId);
      }
    } catch (e) {
      // Kural ihlalleri motordan Türkçe mesajla gelir; kullanıcıya olduğu gibi gösterilir.
      throw new GameError(e instanceof Error ? e.message : 'Hamle uygulanamadı.');
    }

    if (next.version === state.version) {
      return { state: publicView(state, userId), advanced: false, serverNow: now };
    }
    if (!hasHuman(next)) {
      deleteBoth(tx, roomId, tableId);
      return { state: null, advanced: true, removed: true, serverNow: now };
    }
    await writeBoth(tx, roomId, tableId, next);
    return { state: publicView(next, userId), advanced: true, serverNow: now };
  });
}

export async function viewTable(roomId: string, tableId: string, userId: string) {
  const snap = await secretRef(roomId, tableId).get();
  const state = snap.exists ? parseSecret(snap.data()) : null;
  if (!state) throw new GameError('Masa bulunamadı.', 404);
  return publicView(state, userId);
}

/** Masayı kaldırır: kuran her zaman, el bitmişse masadaki herkes. */
export async function dissolveTable(roomId: string, tableId: string, userId: string) {
  await db().runTransaction(async (tx) => {
    const ssnap = await tx.get(secretRef(roomId, tableId));
    const state = ssnap.exists ? parseSecret(ssnap.data()) : null;
    if (!state) {
      tx.delete(pubCol(roomId).doc(tableId));
      return;
    }
    const seated = seatOf(state, userId) >= 0;
    if (state.hostId !== userId && !(seated && state.phase === 'finished')) {
      throw new GameError('Masayı sadece kuran kaldırabilir.', 403);
    }
    deleteBoth(tx, roomId, tableId);
  });
}
