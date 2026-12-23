/** Batak motoru: bütün botlarla oyunlar oynatıp kural ve puan tutarlılığını denetler. */
import { applyAction, legalCards, tick, waitingTable } from '../src/lib/games/batak/engine';
import type { BatakState } from '../src/lib/games/batak/types';

let seed = 7;
const rng = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const fails: string[] = [];
let hands = 0, made = 0, multiRound = 0;

for (let g = 0; g < 300; g++) {
  const mode = g % 2 ? 'team' : 'single';
  let now = 1_000;
  let s: BatakState = applyAction(waitingTable('u', 'U'), { type: 'begin', mode, rounds: 5, fillBots: true }, 'u', now, rng);
  // İnsan koltuğunu da bot yap: tamamen otomatik oyun (oto modunu da sınar).
  let guard = 0, deal = s.dealId, bidActs = 0;
  while (s.phase !== 'finished' && guard++ < 20_000) {
    if (s.dealId !== deal) { deal = s.dealId; bidActs = 0; }
    const before = s;
    now += 400;
    s = tick(s, now, rng);
    if (s === before) continue;
    if (before.phase === 'bidding') { bidActs++; if (bidActs === 5) multiRound++; }
    // Kart korunumu
    const inHands = s.hands.flat().length, inTrick = s.trick.length;
    if (s.phase !== 'handEnd' && s.phase !== 'finished' && inHands + s.played.length !== 52) fails.push(`kart sayısı ${inHands}+${s.played.length}`);
    if (inTrick && s.phase === 'playing' && s.played.length % 4 !== inTrick) fails.push('el/oynanan uyumsuz');
    if (before.phase === 'playing' && s.played.length === before.played.length + 1) {
      const seat = before.turn, card = s.played[s.played.length - 1];
      if (!legalCards(before, seat).includes(card)) fails.push(`kuralsız kart ${card}`);
    }
    if (before.phase === 'trickEnd' && s.phase === 'handEnd') {
      hands++;
      const log = s.log[s.log.length - 1];
      if (log.tricks.reduce((a, b) => a + b, 0) !== 13) fails.push('13 el değil');
      if (s.history.length !== 13) fails.push('geçmiş 13 değil');
      if (log.made) made++;
      const side = mode === 'team' ? [log.bidder, (log.bidder + 2) % 4] : [log.bidder];
      const got = side.reduce((a, i) => a + log.tricks[i], 0);
      if (log.made !== got >= log.bid) fails.push('tuttu/battı yanlış');
      const want = log.made ? 10 * got : -10 * log.bid;
      if (log.delta[log.bidder] !== want) fails.push(`ihaleci puanı ${log.delta[log.bidder]} != ${want}`);
    }
  }
  if (s.phase !== 'finished') fails.push(`oyun bitmedi ${g} ${s.phase}`);
}
// Oto modu: süresini iki kez kaçıran oyuncu koltuğunu kaybetmez, hamle yapınca geri döner.
{
  let now = 0;
  let s = applyAction(waitingTable('u', 'U'), { type: 'begin', mode: 'single', rounds: 3, fillBots: true }, 'u', now, rng);
  let timeouts = 0;
  for (let i = 0; i < 4000 && timeouts < 3; i++) {
    const actor = s.phase === 'bidding' ? s.bidTurn : s.phase === 'trump' ? s.contract?.seat : s.turn;
    now = actor === 0 ? s.deadline : (s.botAt || s.nextAt || now + 500);
    const b = s; s = tick(s, now, rng);
    if (actor === 0 && s !== b) timeouts++;
  }
  if (s.seats[0].type !== 'human' || !s.seats[0].auto) fails.push('oto modu yok');
  s = applyAction(s, { type: 'resume' }, 'u', now, rng);
  if (s.seats[0].auto) fails.push('geri dönülmedi');
}
console.log(JSON.stringify({ hands, madePct: Math.round((100 * made) / hands), multiRound, failCount: fails.length, fails: [...new Set(fails)].slice(0, 8) }, null, 1));
