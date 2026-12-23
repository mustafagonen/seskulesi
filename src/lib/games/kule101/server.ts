import { adminDb } from '@/lib/firebase-admin';
import { isSuper } from '@/lib/roles';
import { loadSuperCommanders } from '@/lib/system-settings';
import { settle, tick } from './bot';
import { applyAction, matchOver, publicView, redact, seatOf, waitingTable } from './engine';
import { fromGameDoc, toGameDoc, type GameKey } from './persist';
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

export const GAME_KEYS: GameKey[] = ['kule101', 'okeyplus'];
const COLLECTION: Record<GameKey, string> = { kule101: 'minigames', okeyplus: 'okeytables' };

const pubCol = (game: GameKey, roomId: string) => db().collection('rooms').doc(roomId).collection(COLLECTION[game]);
const secretRef = (game: GameKey, roomId: string, tableId: string) => (
  db().collection('gameSecrets').doc(`${game}__${roomId}__${tableId}`)
);

export const ID_RE = /^[A-Za-z0-9_-]{1,80}$/;

function parseSecret(game: GameKey, data: FirebaseFirestore.DocumentData | undefined): Kule101State | null {
  return data ? fromGameDoc(data, game) : null;
}

async function writeBoth(
  tx: FirebaseFirestore.Transaction,
  game: GameKey,
  roomId: string,
  tableId: string,
  state: Kule101State,
) {
  tx.set(secretRef(game, roomId, tableId), toGameDoc(state, game));
  tx.set(pubCol(game, roomId).doc(tableId), toGameDoc(redact(state), game));
}

function deleteBoth(tx: FirebaseFirestore.Transaction, game: GameKey, roomId: string, tableId: string) {
  tx.delete(secretRef(game, roomId, tableId));
  tx.delete(pubCol(game, roomId).doc(tableId));
}

export async function createTable(game: GameKey, roomId: string, userId: string, name: string) {
  const snap = await pubCol(game, roomId).get();
  let seated: { id: string; state: Kule101State } | null = null;
  let active = 0;
  for (const d of snap.docs) {
    const st = fromGameDoc(d.data(), game);
    if (!st) continue;
    if (st.seats.some((s) => s.type === 'human')) active += 1;
    if (!seated && st.seats.some((s) => s.type === 'human' && s.userId === userId)) {
      seated = { id: d.id, state: st };
    }
  }
  if (seated) return { tableId: seated.id, existing: true, state: seated.state };
  if (active >= MAX_TABLES) throw new GameError('Bu odada çok fazla masa var. Bir masayı dağıt.');
  const ref = pubCol(game, roomId).doc();
  const state = waitingTable(userId, name);
  const batch = db().batch();
  batch.set(secretRef(game, roomId, ref.id), toGameDoc(state, game));
  batch.set(ref, toGameDoc(redact(state), game));
  await batch.commit();
  return { tableId: ref.id, existing: false, state };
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
    case 'returnDiscard':
    case 'reset':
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
      return { type: 'join', name };
    case 'sit': {
      const n = Number(raw.seat);
      return Number.isInteger(n) && n >= 0 && n <= 3
        ? { type: 'sit', name, seat: n }
        : { type: 'sit', name };
    }
    case 'begin': {
      const n = Number(raw.hands);
      const hands = [3, 5, 7, 9, 11].includes(n) ? n : 11;
      return { type: 'begin', fillBots: raw.fillBots !== false, hands };
    }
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
  game: GameKey,
  roomId: string,
  tableId: string,
  userId: string,
  name: string,
  rawAction: Record<string, unknown>,
): Promise<ActResult> {
  return db().runTransaction(async (tx) => {
    const sref = secretRef(game, roomId, tableId);
    const [ssnap, psnap] = await Promise.all([tx.get(sref), tx.get(pubCol(game, roomId).doc(tableId))]);
    let state = ssnap.exists ? parseSecret(game, ssnap.data()) : null;
    if (!state && psnap.exists) {
      // Eski biçimde (eller açık) kalmış masayı sunucu durumuna al.
      const legacy = fromGameDoc(psnap.data(), game);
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
      deleteBoth(tx, game, roomId, tableId);
      return { state: null, advanced: true, removed: true, serverNow: now };
    }
    await writeBoth(tx, game, roomId, tableId, next);
    return { state: publicView(next, userId), advanced: true, serverNow: now };
  });
}

let quotaUntil = 0;

export function quotaHot() {
  return Date.now() < quotaUntil;
}

export function noteQuota(err: unknown) {
  const code = (err as { code?: number })?.code;
  const msg = err instanceof Error ? err.message : String(err ?? '');
  if (code === 8 || /quota exceeded/i.test(msg)) {
    quotaUntil = Date.now() + 90_000;
    return true;
  }
  return false;
}

async function loadSecret(game: GameKey, roomId: string, tableId: string) {
  if (quotaHot()) throw new GameError('Sunucu biraz yoğun. El az sonra açılır.', 429);
  const keys = [game, ...GAME_KEYS.filter((key) => key !== game)];
  for (const key of keys) {
    try {
      const snap = await secretRef(key, roomId, tableId).get();
      const state = snap.exists ? parseSecret(key, snap.data()) : null;
      if (state) return state;
    } catch (err) {
      if (noteQuota(err)) throw new GameError('Sunucu biraz yoğun. El az sonra açılır.', 429);
      throw err;
    }
  }
  return null;
}

export async function viewTable(game: GameKey, roomId: string, tableId: string, userId: string, also: string[] = []) {
  const state = await loadSecret(game, roomId, tableId);
  if (!state) throw new GameError('Masa bulunamadı.', 404);
  const ids = [userId, ...also].filter((id, i, all) => id && all.indexOf(id) === i);
  const who = ids.find((id) => seatOf(state, id) >= 0) || userId;
  return publicView(state, who);
}

const sweptAt = new Map<string, number>();
const LOBBY_IDLE_MS = 15 * 60_000;
const FINISHED_IDLE_MS = 25_000;
const MATCH_OVER_IDLE_MS = 90_000;
const LATE_MS = 20_000;

/** Açık belgeden: işlem açmadan bu masanın süpürülmesi gerekmiyor. */
function publicIdle(data: FirebaseFirestore.DocumentData | undefined, updatedAt: number, now: number) {
  const state = data ? fromGameDoc(data) : null;
  if (!state) return false;
  const human = state.seats.some((s) => s.type === 'human');
  if (state.phase === 'lobby') return human && now - updatedAt <= LOBBY_IDLE_MS;
  if (state.phase === 'finished') return now - updatedAt < (matchOver(state) ? MATCH_OVER_IDLE_MS : FINISHED_IDLE_MS);
  if (state.phase !== 'playing') return false;
  if (!human) return false;
  const deadline = state.turnDeadline || updatedAt;
  if (now - deadline > LATE_MS) return false;
  return deadline - now > 300;
}

/** Süresi dolan masaları ilerletir. Aynı oda birkaç saniyede bir, ve yalnız işi olan masa okunur. */
export async function sweepTables(roomId: string, games: GameKey[] = GAME_KEYS) {
  const now = Date.now();
  if (quotaHot() || games.length === 0) return;
  if (now - (sweptAt.get(roomId) ?? 0) < 3_000) return;
  sweptAt.set(roomId, now);
  for (const game of games) {
    let snap;
    try {
      snap = await pubCol(game, roomId).get();
    } catch (err) {
      if (noteQuota(err)) return;
      throw err;
    }
    for (const doc of snap.docs) {
      if (quotaHot()) return;
      if (publicIdle(doc.data(), doc.updateTime?.toMillis() ?? 0, Date.now())) continue;
      try {
        await db().runTransaction(async (tx) => {
          const sref = secretRef(game, roomId, doc.id);
          const pub = pubCol(game, roomId).doc(doc.id);
          const [ss, ps] = await Promise.all([tx.get(sref), tx.get(pub)]);
          const state = ss.exists ? parseSecret(game, ss.data()) : null;
          if (!state) {
            if (ps.exists) tx.delete(pub);
            if (ss.exists) tx.delete(sref);
            return;
          }
          const updatedAt = (ss.exists ? ss.updateTime : ps.updateTime)?.toMillis() ?? 0;
          const result = settle(state, Date.now(), updatedAt);
          if (result === 'keep') return;
          if (result === 'drop') deleteBoth(tx, game, roomId, doc.id);
          else writeBoth(tx, game, roomId, doc.id, result);
        });
      } catch (err) {
        if (noteQuota(err)) return;
        console.error('masa süpürülemedi', doc.id, err);
      }
    }
  }
}

export async function deleteRoomTables(roomId: string) {
  const batch = db().batch();
  let n = 0;
  for (const game of GAME_KEYS) {
    const snap = await pubCol(game, roomId).select().get();
    for (const doc of snap.docs) {
      batch.delete(doc.ref);
      batch.delete(secretRef(game, roomId, doc.id));
      n += 1;
    }
  }
  if (n) await batch.commit();
  return n;
}

/** Masayı kaldırır: kuran her zaman, el bitmişse masadaki herkes. */
export async function dissolveTable(game: GameKey, roomId: string, tableId: string, userId: string) {
  await db().runTransaction(async (tx) => {
    const ssnap = await tx.get(secretRef(game, roomId, tableId));
    const state = ssnap.exists ? parseSecret(game, ssnap.data()) : null;
    if (!state) {
      tx.delete(pubCol(game, roomId).doc(tableId));
      return;
    }
    const seated = seatOf(state, userId) >= 0;
    if (state.hostId !== userId && !(seated && state.phase === 'finished')) {
      throw new GameError('Masayı sadece kuran kaldırabilir.', 403);
    }
    deleteBoth(tx, game, roomId, tableId);
  });
}

const clearCache = new Map<string, { at: number; ok: boolean }>();

/** Süper komutan, kule komutanı ya da mimar bu odadaki açık oyunları silebilir. */
export async function canClearGames(userId: string, email: string | null | undefined, roomId: string) {
  const key = `${roomId}:${userId}`;
  const hit = clearCache.get(key);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.ok;
  await loadSuperCommanders();
  let ok = isSuper(email);
  if (!ok && userId) {
    const room = await db().collection('rooms').doc(roomId).get();
    const towerId = room.data()?.towerId as string | undefined;
    const ids = [userId, email || ''].filter(Boolean);
    if (towerId) {
      for (const id of ids) {
        const member = await db().collection('towerMembers').doc(`${towerId}_${id}`).get();
        const role = member.data()?.role as string | undefined;
        if (role === 'commander' || role === 'founder' || role === 'general') { ok = true; break; }
      }
    }
  }
  clearCache.set(key, { at: Date.now(), ok });
  return ok;
}
