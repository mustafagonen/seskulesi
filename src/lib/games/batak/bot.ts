import type { BatakState, Suit } from './types';

/* bot.ts, engine.ts ile karşılıklı içe aktarır; yalnızca fonksiyon çağrıları içerdiği için güvenlidir. */
import { legalCards, minBidFor, canPass, partnerOf, rankOf, suitOf, trickWinner } from './engine';

type Rng = () => number;

/** Verilen kozla bu elin kabaca kaç el alacağı. */
export function estimate(hand: number[], trump: Suit): number {
  let est = 0;
  const trumps = hand.filter((c) => suitOf(c) === trump).map(rankOf).sort((a, b) => b - a);
  const L = trumps.length;
  if (trumps.includes(12)) est += 1;
  if (trumps.includes(11)) est += L >= 2 ? 0.9 : 0.4;
  if (trumps.includes(10)) est += L >= 3 ? 0.7 : 0.2;
  if (trumps.includes(9) && L >= 4) est += 0.5;
  if (trumps.includes(8) && L >= 5) est += 0.4;
  if (L > 4) est += (L - 4) * 0.8;
  for (const su of [0, 1, 2, 3] as Suit[]) {
    if (su === trump) continue;
    const r = hand.filter((c) => suitOf(c) === su).map(rankOf).sort((a, b) => b - a);
    if (r.includes(12)) est += 1;
    if (r.includes(11)) est += r.length >= 2 ? (r.includes(12) ? 0.85 : 0.6) : 0.2;
    if (r.includes(10) && r.length >= 3 && (r.includes(12) || r.includes(11))) est += 0.4;
    if (L >= 3) {
      if (r.length === 0) est += Math.min(2, L - 2) * 0.55;
      else if (r.length === 1 && !r.includes(12)) est += 0.35;
    }
  }
  return est;
}

/**
 * Eşli oyunda iki elin birlikte kaç el alacağı. Katsayılar bot oyunlarından ölçüldü: ortak ortalama
 * beş el katar, kendi elimdeki fazlalığın bir kısmı onunkiyle çakışır.
 */
export const teamEstimate = (hand: number[], trump: Suit) => Math.min(13, 5 + 0.65 * estimate(hand, trump));

export function botTrump(hand: number[]): Suit {
  let best: Suit = 0, bestV = -1;
  for (const su of [0, 1, 2, 3] as Suit[]) {
    const v = estimate(hand, su) + hand.filter((c) => suitOf(c) === su).length * 0.01;
    if (v > bestV) { bestV = v; best = su; }
  }
  return best;
}

export function botBid(s: BatakState, seat: number, rng: Rng): number {
  const hand = s.hands[seat];
  const trump = botTrump(hand);
  const est = s.mode === 'team' ? teamEstimate(hand, trump) : estimate(hand, trump) + 0.75;
  const target = Math.max(0, Math.min(13, Math.floor(est + (rng() < 0.2 ? 0.5 : 0))));
  const min = minBidFor(s);
  if (s.mode === 'team' && s.high && s.high.seat === partnerOf(seat) && canPass(s) && target < s.high.bid + 2) return 0;
  if (!canPass(s)) return Math.max(min, Math.min(13, target));
  if (target >= min) return Math.min(13, Math.max(min, target));
  return 0;
}

const key = (c: number, trump: Suit) => rankOf(c) + (suitOf(c) === trump ? 20 : 0);

export function botPlay(s: BatakState, seat: number, rng: Rng): number {
  const trump = s.contract!.trump as Suit;
  const legal = legalCards(s, seat);
  if (legal.length === 1) return legal[0];
  const hand = s.hands[seat];
  const mineSide = s.contract!.seat === seat || (s.mode === 'team' && s.contract!.seat === partnerOf(seat));
  const asc = [...legal].sort((a, b) => key(a, trump) - key(b, trump));
  const playedSet = new Set(s.played);
  const isMaster = (c: number) => {
    const su = suitOf(c);
    for (let r = rankOf(c) + 1; r < 13; r++) if (!playedSet.has(su * 13 + r) && !hand.includes(su * 13 + r)) return false;
    return true;
  };

  if (s.trick.length === 0) {
    const side = legal.filter((c) => suitOf(c) !== trump);
    const masters = side.filter(isMaster);
    if (masters.length) return masters.sort((a, b) => rankOf(b) - rankOf(a))[0];
    const trumpsHeld = hand.filter((c) => suitOf(c) === trump);
    if (mineSide && legal.some((c) => suitOf(c) === trump) && trumpsHeld.length >= 4 && rng() < 0.6) {
      return legal.filter((c) => suitOf(c) === trump).sort((a, b) => rankOf(b) - rankOf(a))[0];
    }
    const pool = side.length ? side : legal;
    // En uzun renkten en küçük kart.
    const len = (su: number) => hand.filter((c) => suitOf(c) === su).length;
    return [...pool].sort((a, b) => len(suitOf(b)) - len(suitOf(a)) || rankOf(a) - rankOf(b))[0];
  }

  const curWinner = trickWinner(s.trick, trump);
  const partnerWinning = s.mode === 'team' && curWinner === partnerOf(seat);
  const wins = (c: number) => trickWinner([...s.trick, { seat, card: c }], trump) === seat;
  const winners = asc.filter(wins);
  const last = s.trick.length === 3;
  if (partnerWinning && (last || isMaster(s.trick.find((t) => t.seat === curWinner)!.card))) return asc[0];
  if (winners.length) {
    if (last) return winners[0];
    return winners.length > 1 && !mineSide && rng() < 0.15 ? winners[1] : winners[0];
  }
  return asc[0];
}
