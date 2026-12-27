import { createHmac, randomBytes } from 'crypto';
import { dropTable, GameError, gameDb, ID_RE, saveTable, tableRef } from '@/lib/games/live';
import type { LivePacket } from '@/lib/games/live-types';
import { fromDoc } from './doc';
import { applyAction, emptyTable, MIN_BET, REFILL_CHIPS, SEATS, seatOf, settle, START_CHIPS } from './engine';
import type { BJAction, BJCtx, BJState } from './types';

/**
 * Her odanın tek bir blackjack masası vardır: `rooms/{roomId}/blackjack/main`.
 * Fiş bakiyesi `casino_wallets/{userId}` içinde saklanır; masaya oturunca okunur, kalkınca yazılır.
 * Deste sırası gizlidir: belgede yalnızca tohum durur, kartlar sunucudaki gizli anahtarla (HMAC) çözülür.
 */
export { GameError, ID_RE };

export const TABLE_ID = 'main';

const refOf = (roomId: string) => tableRef('blackjack', roomId, TABLE_ID);
const walletRef = (userId: string) => gameDb().collection('casino_wallets').doc(encodeURIComponent(userId).slice(0, 400));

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
  return { gameId: 'blackjack', version: state.version, phase: state.phase, payload: JSON.stringify({ ...state, out: [] }) };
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

export async function actOnTable(roomId: string, userId: string, name: string, raw: Record<string, unknown>) {
  const ref = refOf(roomId);
  const wallet = walletRef(userId);
  return gameDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const state = readState(snap.exists ? snap.data() : undefined);
    state.out = [];
    let walletChips: number | null = null;
    if (raw.type === 'sit' || raw.type === 'rebuy') {
      const w = await tx.get(wallet);
      const have = w.exists ? Number(w.data()?.chips) : NaN;
      walletChips = Number.isFinite(have) ? have : START_CHIPS;
    }
    const now = Date.now();
    const action = sanitize(raw, userId, name, walletChips);
    let next: BJState;
    try {
      next = applyAction(state, action, userId, now, CTX);
    } catch (e) {
      throw new GameError(e instanceof Error ? e.message : 'Hamle uygulanamadı.');
    }
    if (next.version === state.version) return { state, advanced: false, serverNow: now, packet: null };
    const out = next.out;
    next.out = [];
    for (const o of out) tx.set(walletRef(o.userId), { chips: o.chips, updatedAt: now });
    // Cüzdan: oturunca ya da fiş alınınca bakiye masaya taşınır; masadayken cüzdanda "yedek" kalmaz.
    if (action.type === 'sit' || action.type === 'rebuy') {
      tx.set(wallet, { chips: 0, updatedAt: now, atRoom: roomId });
    }
    const packet = writeOrDrop(tx, roomId, next, snap.data());
    return { state: next, advanced: true, serverNow: now, packet };
  });
}

function sanitize(raw: Record<string, unknown>, userId: string, name: string, wallet: number | null): BJAction {
  switch (raw.type) {
    case 'sit': {
      const seat = Number(raw.seat);
      if (!Number.isInteger(seat) || seat < 0 || seat >= SEATS) throw new GameError('Geçersiz koltuk.');
      const have = wallet ?? START_CHIPS;
      return { type: 'sit', seat, name, chips: have < MIN_BET ? REFILL_CHIPS : have };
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
    state.out = [];
    const result = settle(state, Date.now(), snap.updateTime?.toMillis() ?? 0, CTX);
    if (result === 'keep') {
      return { packet: { game: 'blackjack' as const, tableId: TABLE_ID, rev: Number(data.rev) || 0, doc: toDoc(state) }, changed: false };
    }
    const t = Date.now();
    if (result === 'drop') {
      for (const s of state.seats) if (s) tx.set(walletRef(s.userId), { chips: s.chips + s.bet, updatedAt: t });
      return { packet: dropTable(tx, 'blackjack', roomId, TABLE_ID, data), changed: true };
    }
    const out = result.out;
    result.out = [];
    for (const o of out) tx.set(walletRef(o.userId), { chips: o.chips, updatedAt: t });
    return { packet: writeOrDrop(tx, roomId, result, data), changed: true };
  });
}

/** Masayı kapatır; oturanların fişi cüzdanına döner. */
export async function closeBlackjack(roomId: string): Promise<LivePacket | null> {
  return gameDb().runTransaction(async (tx) => {
    const snap = await tx.get(refOf(roomId));
    if (!snap.exists) return null;
    const state = readState(snap.data());
    for (const s of state.seats) if (s) tx.set(walletRef(s.userId), { chips: s.chips + s.bet, updatedAt: Date.now() });
    return dropTable(tx, 'blackjack', roomId, TABLE_ID, snap.data());
  });
}

export { seatOf };
