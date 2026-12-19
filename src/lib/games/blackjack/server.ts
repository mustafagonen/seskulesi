import { createHmac, randomBytes } from 'crypto';
import { adminDb } from '@/lib/firebase-admin';
import { GameError, ID_RE, noteQuota, quotaHot } from '@/lib/games/kule101/server';
import { fromDoc } from './doc';
import { applyAction, emptyTable, MIN_BET, REFILL_CHIPS, SEATS, seatOf, settle, START_CHIPS } from './engine';
import type { BJAction, BJCtx, BJState } from './types';

/**
 * Her odanın tek bir blackjack masası vardır: `rooms/{roomId}/blackjack/main`.
 * Fiş bakiyesi `casino_wallets/{userId}` içinde saklanır; masaya oturunca okunur, kalkınca yazılır.
 * Deste sırası gizlidir: belgede yalnızca tohum durur, kartlar sunucudaki gizli anahtarla (HMAC) çözülür.
 */
export { GameError, ID_RE };

const TABLE_ID = 'main';

function db() {
  if (!adminDb) throw new GameError('Sunucu Firebase yapılandırması eksik.', 503);
  return adminDb;
}
const col = (roomId: string) => db().collection('rooms').doc(roomId).collection('blackjack');
const walletRef = (userId: string) => db().collection('casino_wallets').doc(encodeURIComponent(userId).slice(0, 400));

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

export interface BJDoc {
  gameId: 'blackjack';
  version: number;
  phase: BJState['phase'];
  payload: string;
}

export function toDoc(state: BJState): BJDoc {
  return { gameId: 'blackjack', version: state.version, phase: state.phase, payload: JSON.stringify({ ...state, out: [] }) };
}

function readState(data: FirebaseFirestore.DocumentData | undefined): BJState {
  const state = data ? fromDoc(data) : null;
  return state ?? emptyTable();
}

export async function actOnTable(roomId: string, userId: string, name: string, raw: Record<string, unknown>) {
  const ref = col(roomId).doc(TABLE_ID);
  const wallet = walletRef(userId);
  return db().runTransaction(async (tx) => {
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
    if (next.version === state.version) return { state, advanced: false, serverNow: now };
    const out = next.out;
    next.out = [];
    for (const o of out) tx.set(walletRef(o.userId), { chips: o.chips, updatedAt: now });
    // Cüzdan: oturunca ya da fiş alınınca bakiye masaya taşınır; masadayken cüzdanda "yedek" kalmaz.
    if (action.type === 'sit' || action.type === 'rebuy') {
      tx.set(wallet, { chips: 0, updatedAt: now, atRoom: roomId });
    }
    if (next.seats.every((s) => !s) && next.phase === 'betting') tx.delete(ref);
    else tx.set(ref, toDoc(next));
    return { state: next, advanced: true, serverNow: now };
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

const sweptAt = new Map<string, number>();

export async function sweepBlackjack(roomId: string) {
  const now = Date.now();
  if (quotaHot()) return;
  if (now - (sweptAt.get(roomId) ?? 0) < 3_000) return;
  sweptAt.set(roomId, now);
  const ref = col(roomId).doc(TABLE_ID);
  try {
    await db().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return;
      const state = readState(snap.data());
      state.out = [];
      const result = settle(state, Date.now(), snap.updateTime?.toMillis() ?? 0, CTX);
      if (result === 'keep') return;
      const t = Date.now();
      if (result === 'drop') {
        for (const s of state.seats) if (s) tx.set(walletRef(s.userId), { chips: s.chips + s.bet, updatedAt: t });
        tx.delete(ref);
        return;
      }
      const out = result.out;
      result.out = [];
      for (const o of out) tx.set(walletRef(o.userId), { chips: o.chips, updatedAt: t });
      if (result.seats.every((s) => !s) && result.phase === 'betting') tx.delete(ref);
      else tx.set(ref, toDoc(result));
    });
  } catch (err) {
    if (noteQuota(err)) return;
    console.error('blackjack süpürülemedi', err);
  }
}

export async function deleteRoomBlackjack(roomId: string) {
  const ref = col(roomId).doc(TABLE_ID);
  const snap = await ref.get();
  if (!snap.exists) return 0;
  const state = readState(snap.data());
  const batch = db().batch();
  for (const s of state.seats) if (s) batch.set(walletRef(s.userId), { chips: s.chips + s.bet, updatedAt: Date.now() });
  batch.delete(ref);
  await batch.commit();
  return 1;
}

export { seatOf };
