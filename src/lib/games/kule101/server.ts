import { isSuper } from '@/lib/roles';
import { loadSuperCommanders } from '@/lib/system-settings';
import { dropTable, GameError, gameDb, ID_RE, newTableId, noteQuota, quotaHot, saveTable, storedTables, tableRef } from '@/lib/games/live';
import type { LivePacket } from '@/lib/games/live-types';
import { settle, tick } from './bot';
import { applyAction, publicView, redact, seatOf, waitingTable } from './engine';
import { fromGameDoc, toGameDoc, type GameKey } from './persist';
import type { Tile } from './tiles';
import type { Kule101Action, Kule101State } from './types';

/**
 * Sunucu otoriteli masa yönetimi.
 *  - Tam durum (eller + yer) `gameSecrets` koleksiyonunda durur.
 *  - Odadakilere yalnızca elleri ve yeri kapalı görünüm gönderilir (`live.ts`).
 *  - Her hamle bir Firestore işlemi (transaction) içinde uygulanır; böylece iki hamle
 *    aynı anda gelse bile biri diğerinin üstüne yazamaz.
 */

const MAX_TABLES = 8;

export { GameError, ID_RE, noteQuota, quotaHot };

export const GAME_KEYS: GameKey[] = ['kule101', 'okeyplus'];

type Data = FirebaseFirestore.DocumentData;

/**
 * Her koltuğun eli en son hangi sürümde değişti? Oyuncu, eli değişmediyse
 * sunucudan yeniden istemez; her hamlede bir okuma tasarruf edilir.
 */
function handVersions(state: Kule101State, before?: Kule101State | null, prev?: Data): number[] {
  const old = Array.isArray(prev?.handVer) ? (prev.handVer as number[]) : [];
  return state.hands.map((hand, i) => (
    before && old[i] !== undefined && JSON.stringify(before.hands[i]) === JSON.stringify(hand) ? old[i] : state.version
  ));
}

function openDoc(state: Kule101State, game: GameKey, handVer: number[]) {
  return { ...toGameDoc(redact(state), game), handVer };
}

/** Odadakilerin göreceği belge. */
export function publicDoc(game: GameKey, data: Data) {
  const state = fromGameDoc(data, game);
  return state ? openDoc(state, game, Array.isArray(data.handVer) ? data.handVer : handVersions(state)) : null;
}

/**
 * Oynanan masayı oda geçmişine işler. Eskiden odadaki her istemci dakikada bir okuyup
 * yazıyordu; şimdi yalnızca evre değişince, hamleyle aynı işlemde tek yazma yapılır.
 */
function notePlay(
  tx: FirebaseFirestore.Transaction | FirebaseFirestore.WriteBatch,
  roomId: string,
  tableId: string,
  before: Kule101State | null | undefined,
  after: Kule101State | null,
) {
  const was = before?.phase ?? 'lobby';
  const is = after?.phase ?? (was === 'lobby' ? 'lobby' : 'finished');
  if (was === is || is === 'lobby') return;
  const state = after ?? before!;
  const now = Date.now();
  const humans = state.seats.filter((s) => s.type === 'human');
  const host = state.seats.find((s) => s.userId === state.hostId);
  const key = `${roomId}_${tableId}`;
  (tx as FirebaseFirestore.WriteBatch).set(gameDb().collection('roomPlays').doc(key), {
    id: key,
    roomId,
    tableId,
    game: '101Kule',
    phase: is,
    updatedAt: now,
    endedAt: is === 'playing' ? null : now,
    ...(was === 'lobby' ? { startedAt: now } : {}),
    ...(humans.length ? { hostName: host?.name || humans[0].name || 'Masa', players: humans.map((s) => ({ userId: s.userId, name: s.name })) } : {}),
  }, { merge: true });
}

/** Masayı kaldırır; yarım kalan oyun geçmişte bitmiş görünür. */
function drop(tx: FirebaseFirestore.Transaction | FirebaseFirestore.WriteBatch, game: GameKey, roomId: string, tableId: string, state?: Kule101State | null, prev?: Data) {
  notePlay(tx, roomId, tableId, state, null);
  return dropTable(tx, game, roomId, tableId, prev);
}

/** Toplu kapatma: masayı ve geçmiş kaydını aynı yazmada bitirir. */
export const closeStored = (tx: FirebaseFirestore.WriteBatch, game: GameKey, roomId: string, tableId: string, data: Data) =>
  drop(tx, game, roomId, tableId, fromGameDoc(data, game), data);

function write(
  tx: FirebaseFirestore.Transaction | FirebaseFirestore.WriteBatch,
  game: GameKey,
  roomId: string,
  tableId: string,
  state: Kule101State,
  before?: Kule101State | null,
  prev?: Data,
): LivePacket {
  const handVer = handVersions(state, before, prev);
  notePlay(tx, roomId, tableId, before, state);
  return saveTable(tx, game, roomId, tableId, { ...toGameDoc(state, game), handVer }, openDoc(state, game, handVer), prev);
}

export async function createTable(game: GameKey, roomId: string, userId: string, name: string) {
  let active = 0;
  for (const { tableId, data } of await storedTables(roomId, game)) {
    const st = fromGameDoc(data, game);
    if (!st) continue;
    if (st.seats.some((s) => s.type === 'human')) active += 1;
    if (seatOf(st, userId) >= 0) return { tableId, existing: true, state: publicView(st, userId), packet: null };
  }
  if (active >= MAX_TABLES) throw new GameError('Bu odada çok fazla masa var. Bir masayı dağıt.');
  const tableId = newTableId();
  const state = waitingTable(userId, name);
  const batch = gameDb().batch();
  const packet = write(batch, game, roomId, tableId, state);
  await batch.commit();
  return { tableId, existing: false, state, packet };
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
  packet: LivePacket | null;
}

export async function actOnTable(
  game: GameKey,
  roomId: string,
  tableId: string,
  userId: string,
  name: string,
  rawAction: Record<string, unknown>,
): Promise<ActResult> {
  return gameDb().runTransaction(async (tx) => {
    const snap = await tx.get(tableRef(game, roomId, tableId));
    const data = snap.data();
    const state = data ? fromGameDoc(data, game) : null;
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
      return { state: publicView(state, userId), advanced: false, serverNow: now, packet: null };
    }
    if (!hasHuman(next)) {
      const packet = drop(tx, game, roomId, tableId, state, data);
      return { state: null, advanced: true, removed: true, serverNow: now, packet };
    }
    const packet = write(tx, game, roomId, tableId, next, state, data);
    return { state: publicView(next, userId), advanced: true, serverNow: now, packet };
  });
}

export async function viewTable(game: GameKey, roomId: string, tableId: string, userId: string, also: string[] = []) {
  if (quotaHot()) throw new GameError('Sunucu biraz yoğun. El az sonra açılır.', 429);
  const data = (await tableRef(game, roomId, tableId).get()).data();
  const state = data ? fromGameDoc(data, game) : null;
  if (!state) throw new GameError('Masa bulunamadı.', 404);
  const ids = [userId, ...also].filter((id, i, all) => id && all.indexOf(id) === i);
  const who = ids.find((id) => seatOf(state, id) >= 0) || userId;
  return publicView(state, who);
}

/** Zamanı gelen masayı ilerletir. Dönen paket her durumda masanın son halidir. */
export async function sweepTable(game: GameKey, roomId: string, tableId: string): Promise<{ packet: LivePacket; changed: boolean }> {
  return gameDb().runTransaction(async (tx) => {
    const snap = await tx.get(tableRef(game, roomId, tableId));
    const data = snap.data();
    const state = data ? fromGameDoc(data, game) : null;
    if (!data || !state) return { packet: drop(tx, game, roomId, tableId, state, data), changed: true };
    const result = settle(state, Date.now(), snap.updateTime?.toMillis() ?? 0);
    if (result === 'keep') return { packet: { game, tableId, rev: Number(data.rev) || 0, doc: publicDoc(game, data) }, changed: false };
    if (result === 'drop') return { packet: drop(tx, game, roomId, tableId, state, data), changed: true };
    return { packet: write(tx, game, roomId, tableId, result, state, data), changed: true };
  });
}

/** Masayı kaldırır: kuran her zaman, el bitmişse masadaki herkes. */
export async function dissolveTable(game: GameKey, roomId: string, tableId: string, userId: string): Promise<LivePacket> {
  return gameDb().runTransaction(async (tx) => {
    const snap = await tx.get(tableRef(game, roomId, tableId));
    const data = snap.data();
    const state = data ? fromGameDoc(data, game) : null;
    if (state) {
      const seated = seatOf(state, userId) >= 0;
      if (state.hostId !== userId && !(seated && state.phase === 'finished')) {
        throw new GameError('Masayı sadece kuran kaldırabilir.', 403);
      }
    }
    return drop(tx, game, roomId, tableId, state, data);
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
    const room = await gameDb().collection('rooms').doc(roomId).get();
    const towerId = room.data()?.towerId as string | undefined;
    const ids = [userId, email || ''].filter(Boolean);
    if (towerId) {
      for (const id of ids) {
        const member = await gameDb().collection('towerMembers').doc(`${towerId}_${id}`).get();
        const role = member.data()?.role as string | undefined;
        if (role === 'commander' || role === 'founder' || role === 'general') { ok = true; break; }
      }
    }
  }
  clearCache.set(key, { at: Date.now(), ok });
  return ok;
}
