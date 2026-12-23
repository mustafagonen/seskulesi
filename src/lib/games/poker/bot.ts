import { equityVsRandom, type Rng } from './hand';
import type { PokerState } from './types';

/**
 * Poker botu: Monte Carlo ile rastgele ellere karşı kazanma payını hesaplar, pot oranına göre karar verir.
 * Karakterine göre blöf yapar, yavaş oynar (slowplay), c-bet ve çalma (steal) dener.
 */

type Move = { kind: 'fold' | 'check' | 'call' | 'raise' | 'allin'; to?: number };

const STYLES = [
  { loose: -0.04, aggr: 0.75, bluff: 0.04, slow: 0.1 }, // sıkı
  { loose: 0, aggr: 1, bluff: 0.09, slow: 0.15 }, // dengeli
  { loose: 0.05, aggr: 1.35, bluff: 0.15, slow: 0.08 }, // gevşek-agresif
  { loose: 0.03, aggr: 1.2, bluff: 0.24, slow: 0.2 }, // blöfçü
];

export function botMove(s: PokerState, seat: number, rng: Rng = Math.random): Move {
  const x = s.seats[seat];
  const st = STYLES[x.style ?? 1] ?? STYLES[1];
  const hole = s.holes[seat];
  const opp = Math.max(1, s.seats.filter((_, i) => i !== seat && s.inHand[i] && !s.folded[i]).length);
  const pot = s.pot + s.bets.reduce((a, b) => a + b, 0);
  const toCall = Math.max(0, s.currentBet - s.bets[seat]);
  const stack = x.stack;
  const bb = s.bb;
  const maxTo = s.bets[seat] + stack;
  const minTo = s.currentBet + Math.max(s.minRaise, bb);
  const round = (v: number) => Math.max(minTo, Math.round(v / s.sb) * s.sb);
  const raise = (to: number): Move => {
    const t = round(to);
    return t >= maxTo * 0.8 ? { kind: 'allin' } : { kind: 'raise', to: t };
  };
  const passive = (): Move => (toCall === 0 ? { kind: 'check' } : { kind: 'fold' });
  const r = rng();

  const iters = opp >= 3 ? 140 : 220;
  const eq = hole.length === 2 && hole.every((c) => c >= 0) ? equityVsRandom(hole, s.board, Math.min(opp, 4), iters, rng) : 0;
  const fair = 1 / (opp + 1);
  const edge = eq - fair;

  if (s.street === 'preflop') {
    const unopened = s.currentBet <= bb;
    if (stack <= bb * 12) {
      if (edge > 0.06 - st.loose) return { kind: 'allin' };
      return toCall <= bb * 0.5 && edge > -0.04 ? { kind: 'call' } : passive();
    }
    if (edge > 0.22) {
      if (s.currentBet >= bb * 7 && edge > 0.3 && r < 0.5 * st.aggr) return { kind: 'allin' };
      if (r < 0.12 + st.slow * 0.5 && !unopened) return { kind: 'call' };
      return raise(unopened ? bb * (2.5 + rng()) + pot * 0.3 : s.currentBet * (2.6 + rng() * 0.8));
    }
    if (edge > 0.06 - st.loose) {
      if (unopened) return r < 0.55 * st.aggr ? raise(bb * (2.2 + rng())) : toCall ? { kind: 'call' } : { kind: 'check' };
      return toCall <= Math.max(bb * 4, stack * 0.08) ? { kind: 'call' } : passive();
    }
    if (unopened && r < st.bluff * (opp <= 2 ? 1.6 : 0.8)) return raise(bb * (2.3 + rng() * 0.7)); // kör çalma
    if (toCall <= bb * 0.5 && edge > -0.06) return { kind: 'call' };
    return passive();
  }

  // Flop ve sonrası
  const potOdds = toCall / (pot + toCall);
  const late = s.street === 'river';
  if (toCall === 0) {
    if (edge > 0.25 || eq > 0.72) {
      if (r < st.slow && !late) return { kind: 'check' };
      return raise(pot * (0.55 + rng() * 0.35 * st.aggr));
    }
    if (edge > 0.08) return r < 0.5 * st.aggr ? raise(pot * (0.4 + rng() * 0.25)) : { kind: 'check' };
    // c-bet: önceki turun saldırganı flopta devam bahsi yapar.
    if (s.street === 'flop' && s.lastAggressor === seat && opp <= 2 && r < 0.5 * st.aggr) return raise(pot * 0.5);
    if (r < st.bluff * (opp <= 2 ? 1.4 : 0.5)) return raise(pot * (0.55 + rng() * 0.3));
    return { kind: 'check' };
  }
  if (eq > 0.75 || edge > 0.32) {
    if (r < 0.55 * st.aggr) return raise(s.currentBet + (pot + toCall) * (0.7 + rng() * 0.3));
    return { kind: 'call' };
  }
  const need = potOdds + 0.03 - st.loose;
  if (eq >= need) {
    if (toCall > stack * 0.6 && eq < 0.5) return { kind: 'fold' };
    return { kind: 'call' };
  }
  // Yarı blöf / saf blöf artırma
  if (opp === 1 && !late && r < st.bluff * 0.5) return raise(s.currentBet + (pot + toCall) * 0.75);
  return { kind: 'fold' };
}
