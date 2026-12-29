import { createHash, createHmac, randomBytes } from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { dropTable, GameError, gameDb, ID_RE, publish, saveTable, tableRef } from '@/lib/games/live';
import type { LivePacket } from '@/lib/games/live-types';
import { fromDoc } from './doc';
import { applyAction, cashOut, dissolve, emptyTable, MIN_BET, REFILL_CHIPS, SEATS, seatOf, settle, START_CHIPS } from './engine';
import type { BJAction, BJCtx, BJState, BustBoard } from './types';

/**
 * Her odanın tek bir blackjack masası vardır: `rooms/{roomId}/blackjack/main`.
 * Fiş bakiyesi `casino_wallets/{userId}` içinde saklanır; masaya oturunca okunur, kalkınca yazılır.
 * Fişler masadayken cüzdanda `atRoom` durur; `broke`, son iflasın sayıldığını ve henüz fiş alınmadığını söyler.
 * Deste sırası gizlidir: belgede yalnızca tohum durur, kartlar sunucudaki gizli anahtarla (HMAC) çözülür.
 */
export { GameError, ID_RE };

export const TABLE_ID = 'main';

const refOf = (roomId: string) => tableRef('blackjack', roomId, TABLE_ID);
const walletRef = (userId: string) => gameDb().collection('casino_wallets').doc(encodeURIComponent(userId).slice(0, 400));

type Tx = FirebaseFirestore.Transaction;

/** Fişler masadan cüzdana döner. */
const toWallet = (tx: Tx, userId: string, chips: number, now: number) =>
  tx.set(walletRef(userId), { chips, updatedAt: now, atRoom: FieldValue.delete() }, { merge: true });

/* ───────── iflas tablosu ───────── */

/** Bütün oyuncuların iflas sayıları tek belgede durur: tabloyu göstermek tek okumadır. */
const bustRef = () => gameDb().collection('casino_stats').doc('blackjack');
/** Kimlik e-posta olabilir; belgede ve yanıtta açık durmasın. */
const bustKey = (userId: string) => createHash('sha256').update(userId).digest('hex').slice(0, 24);

type BustDoc = { total?: number; players?: Record<string, { count?: number; name?: string; at?: number }> };

function recordBusts(tx: Tx, list: { userId: string; name: string }[], now: number) {
  if (!list.length) return;
  const players = Object.fromEntries(list.map((p) => [bustKey(p.userId), { count: FieldValue.increment(1), name: p.name, at: now }]));
  tx.set(bustRef(), { total: FieldValue.increment(list.length), players }, { merge: true });
  for (const p of list) tx.set(walletRef(p.userId), { broke: true }, { merge: true });
}

let bustCache: { at: number; doc: BustDoc } | null = null;
const BUST_CACHE_MS = 60_000;
/** Aynı iflası gören herkes birlikte sorar; belge en çok saniyede bir okunur. */
const BUST_GAP_MS = 1_000;

/** `since`: istemcinin bildiği son iflasın zamanı; önbellek ondan eskiyse tablo yeniden okunur. */
export async function bustBoard(userId: string, since: number): Promise<BustBoard> {
  const now = Date.now();
  const age = bustCache ? now - bustCache.at : Infinity;
  if (!bustCache || age > BUST_CACHE_MS || (age > BUST_GAP_MS && bustCache.at < since)) {
    bustCache = { at: now, doc: ((await bustRef().get()).data() ?? {}) as BustDoc };
  }
  const mine = bustKey(userId);
  const rows = Object.entries(bustCache.doc.players ?? {})
    .map(([key, p]) => ({ name: String(p.name ?? 'Oyuncu'), count: Number(p.count) || 0, at: Number(p.at) || 0, me: key === mine }))
    .filter((p) => p.count > 0)
    .sort((a, b) => b.count - a.count || b.at - a.at);
  return { total: rows.reduce((a, p) => a + p.count, 0), rows };
}

const SECRET = process.env.BLACKJACK_SECRET || process.env.NEXTAUTH_SECRET || 'kule-casino-dev-secret';
const decks = new Map<string, number[]>();

function deckFor(seed: string): number[] {
  const hit = decks.get(seed);
  if (hit) return hit;
  const cards = Array.from({ length: 52 * 6 }, (_, i) => i % 52);
  const stream = (i: number) => createHmac('sha256', SECRET).update(`${seed}:${i}`).digest().readUInt32BE(0);
  for (let i = cards.length - 1; i > 0; i--) {
    const j = stream(i) % (i + 1);
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  decks.set(seed, cards);
  if (decks.size > 40) decks.delete(decks.keys().next().value as string);
  return cards;
}

export const CTX: BJCtx = { deck: deckFor, newSeed: () => randomBytes(12).toString('hex') };

export type BJDoc = {
  gameId: 'blackjack';
  version: number;
  phase: BJState['phase'];
  payload: string;
};

export function toDoc(state: BJState): BJDoc {
  return { gameId: 'blackjack', version: state.version, phase: state.phase, payload: JSON.stringify({ ...state, out: [], broke: [] }) };
}

/** Odadakilerin göreceği belge (deste zaten gizli anahtarla çözülür, belgede yoktur). */
export const publicDoc = (data: FirebaseFirestore.DocumentData) => {
  const state = fromDoc(data);
  return state ? toDoc(state) : null;
};

/** Masa boşaldıysa belgeyi kaldırır, değilse kaydeder. */
function writeOrDrop(tx: FirebaseFirestore.Transaction, roomId: string, state: BJState, prev?: FirebaseFirestore.DocumentData): LivePacket {
  if (state.seats.every((s) => !s) && state.phase === 'betting') return dropTable(tx, 'blackjack', roomId, TABLE_ID, prev);
  return saveTable(tx, 'blackjack', roomId, TABLE_ID, toDoc(state), toDoc(state), prev);
}

function readState(data: FirebaseFirestore.DocumentData | undefined): BJState {
  const state = data ? fromDoc(data) : null;
  return state ?? emptyTable();
}

/** Oyuncu başka bir odanın masasında kalmışsa oradan kaldırır: fişleri iki masada birden sayılmaz. */
async function leaveOther(tx: Tx, roomId: string, userId: string, now: number) {
  const snap = await tx.get(refOf(roomId));
  const table = readState(snap.data());
  if (seatOf(table, userId) < 0) return null;
  table.out = []; table.broke = [];
  const next = applyAction(table, { type: 'leave', userId }, userId, now, CTX);
  return {
    chips: next.out.find((o) => o.userId === userId)?.chips ?? null,
    save: () => {
      recordBusts(tx, next.broke, now);
      for (const o of next.out) toWallet(tx, o.userId, o.chips, now);
      return writeOrDrop(tx, roomId, next, snap.data());
    },
    broke: next.broke.some((b) => b.userId === userId),
  };
}

export async function actOnTable(roomId: string, userId: string, name: string, raw: Record<string, unknown>) {
  const ref = refOf(roomId);
  const wallet = walletRef(userId);
  const result = await gameDb().runTransaction(async (tx) => {
    const now = Date.now();
    const snap = await tx.get(ref);
    const stored = readState(snap.exists ? snap.data() : undefined);
    stored.out = []; stored.broke = [];
    // Süresi dolan adımlar önce işlenir: kalkmakta olan oyuncunun fişi cüzdana dönmeden yeni koltuğa oturulmaz.
    const state = applyAction(stored, { type: 'hurry' }, userId, now, CTX);
    const { out, broke } = state;
    state.out = []; state.broke = [];
    let have: number | null = null;
    let refill = false;
    let missed = false;
    let other: { room: string; packet: LivePacket } | null = null;
    if (raw.type === 'sit' || raw.type === 'rebuy') {
      const w = (await tx.get(wallet)).data();
      let counted = w?.broke === true || broke.some((b) => b.userId === userId);
      // Cüzdan 0 görünür çünkü fişler bir masadadır; masa bulunamazsa bu bir iflas değildir.
      let onTable = typeof w?.atRoom === 'string';
      have = Number.isFinite(Number(w?.chips ?? NaN)) ? Number(w!.chips) : START_CHIPS;
      const back = out.find((o) => o.userId === userId);
      if (back) { have = back.chips; onTable = false; }
      if (raw.type === 'sit' && !back && onTable && w!.atRoom !== roomId && ID_RE.test(w!.atRoom)) {
        const left = await leaveOther(tx, w!.atRoom, userId, now);
        if (left) {
          const packet = left.save();
          other = { room: w!.atRoom, packet };
          if (left.chips === null) return { other, blocked: true as const };
          have = left.chips; onTable = false; counted ||= left.broke;
        }
      }
      refill = raw.type === 'rebuy' || have < MIN_BET;
      missed = refill && !counted && (raw.type === 'rebuy' || !onTable);
    }
    const action = sanitize(raw, userId, name, refill ? REFILL_CHIPS : have);
    let next: BJState;
    try {
      next = applyAction(state, action, userId, now, CTX);
    } catch (e) {
      throw new GameError(e instanceof Error ? e.message : 'Hamle uygulanamadı.');
    }
    if (next.version === stored.version) return { other, state: stored, advanced: false, serverNow: now, packet: null };
    out.push(...next.out);
    broke.push(...next.broke);
    next.out = []; next.broke = [];
    // Sayaç gelmeden önce fişi bitmiş oyuncunun iflası, fiş alırken yazılır.
    if (missed) broke.push({ userId, name: name.slice(0, 20) });
    recordBusts(tx, broke, now);
    for (const o of out) toWallet(tx, o.userId, o.chips, now);
    // Cüzdan: oturunca ya da fiş alınınca bakiye masaya taşınır; masadayken cüzdanda "yedek" kalmaz.
    if (action.type === 'sit' || action.type === 'rebuy') {
      tx.set(wallet, { chips: 0, updatedAt: now, atRoom: roomId, ...(refill ? { broke: false } : {}) }, { merge: true });
    }
    const packet = writeOrDrop(tx, roomId, next, snap.data());
    return { other, state: next, advanced: true, serverNow: now, packet };
  });
  const { other, ...rest } = result;
  if (other) await publish(other.room, [other.packet]);
  if ('blocked' in rest) throw new GameError('Diğer odadaki elin bitiyor. Birkaç saniye sonra tekrar otur.', 409);
  return rest;
}

function sanitize(raw: Record<string, unknown>, userId: string, name: string, wallet: number | null): BJAction {
  switch (raw.type) {
    case 'sit': {
      const seat = Number(raw.seat);
      if (!Number.isInteger(seat) || seat < 0 || seat >= SEATS) throw new GameError('Geçersiz koltuk.');
      return { type: 'sit', seat, name, chips: wallet ?? START_CHIPS };
    }
    case 'rebuy': return { type: 'rebuy', chips: REFILL_CHIPS };
    case 'leave': return { type: 'leave', userId };
    case 'bet': {
      const amount = Number(raw.amount);
      if (!Number.isFinite(amount)) throw new GameError('Geçersiz bahis.');
      return { type: 'bet', amount };
    }
    case 'ready': return { type: 'ready' };
    case 'insurance': return { type: 'insurance', take: raw.take === true };
    case 'hit': return { type: 'hit' };
    case 'stand': return { type: 'stand' };
    case 'double': return { type: 'double' };
    case 'split': return { type: 'split' };
    case 'hurry': return { type: 'hurry' };
    default: throw new GameError('Bilinmeyen hamle.');
  }
}

/** Zamanı gelen masayı ilerletir. Dönen paket her durumda masanın son halidir. */
export async function sweepTable(roomId: string): Promise<{ packet: LivePacket; changed: boolean }> {
  return gameDb().runTransaction(async (tx) => {
    const snap = await tx.get(refOf(roomId));
    const data = snap.data();
    if (!data) return { packet: dropTable(tx, 'blackjack', roomId, TABLE_ID), changed: true };
    const state = readState(data);
    state.out = []; state.broke = [];
    const result = settle(state, Date.now(), snap.updateTime?.toMillis() ?? 0, CTX);
    if (result === 'keep') {
      return { packet: { game: 'blackjack' as const, tableId: TABLE_ID, rev: Number(data.rev) || 0, doc: toDoc(state) }, changed: false };
    }
    const t = Date.now();
    if (result === 'drop') {
      for (const s of state.seats) if (s) toWallet(tx, s.userId, cashOut(state, s), t);
      return { packet: dropTable(tx, 'blackjack', roomId, TABLE_ID, data), changed: true };
    }
    const { out, broke } = result;
    result.out = []; result.broke = [];
    recordBusts(tx, broke, t);
    for (const o of out) toWallet(tx, o.userId, o.chips, t);
    return { packet: writeOrDrop(tx, roomId, result, data), changed: true };
  });
}

/** Kuran masayı dağıtır: oyun biter, herkes fişiyle kalkar. */
export async function dissolveTable(roomId: string, userId: string): Promise<LivePacket> {
  return gameDb().runTransaction(async (tx) => {
    const snap = await tx.get(refOf(roomId));
    const data = snap.data();
    const state = readState(data);
    if (data && state.hostId !== userId) throw new GameError('Masayı sadece kuran dağıtabilir.', 403);
    const t = Date.now();
    const { out, broke } = dissolve(state, t, CTX);
    recordBusts(tx, broke, t);
    for (const o of out) toWallet(tx, o.userId, o.chips, t);
    return dropTable(tx, 'blackjack', roomId, TABLE_ID, data);
  });
}

/** Masayı kapatır; oturanların fişi cüzdanına döner. */
export async function closeBlackjack(roomId: string): Promise<LivePacket | null> {
  return gameDb().runTransaction(async (tx) => {
    const snap = await tx.get(refOf(roomId));
    if (!snap.exists) return null;
    const state = readState(snap.data());
    for (const s of state.seats) if (s) toWallet(tx, s.userId, cashOut(state, s), Date.now());
    return dropTable(tx, 'blackjack', roomId, TABLE_ID, snap.data());
  });
}

export { seatOf };
