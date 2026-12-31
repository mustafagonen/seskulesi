/** Batak motoru: bütün botlarla oyunlar oynatıp kural ve puan tutarlılığını denetler. */
import {
  AUTO_MS, applyAction, controllerOf, dummyOf, legalCards, minBidFor, moverOf, partnerOf, publicView, redact, suitOf, tick, TEAM_MIN_BID, TURN_MS,
  waitingTable,
} from '../src/lib/games/batak/engine';
import type { BatakState, Suit } from '../src/lib/games/batak/types';

let seed = 7;
const rng = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const fails: string[] = [];
let hands = 0, made = 0, multiRound = 0, teamHands = 0, teamMade = 0, teamForced = 0;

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
      if (mode === 'team') { teamHands++; if (log.made) teamMade++; if (s.bids.filter((b) => b === 0).length === 3 && log.bidder === s.dealer && log.bid === TEAM_MIN_BID) teamForced++; }
      if (log.bid < (mode === 'team' ? TEAM_MIN_BID : 4)) fails.push(`${mode} ihale ${log.bid}`);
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
// Yer eli: eşli oyunda koz seçilince ihalecinin ortağı elini açar, iki eli de ihaleci oynar.
let dummyHands = 0, dummyPlays = 0;
const throws = (fn: () => unknown) => { try { fn(); return false; } catch { return true; } };
const same = (a: number[], b: number[]) => a.length === b.length && a.every((c, i) => c === b[i]);
/** Dört gerçek oyunculu eşli masa; koz seçilmiş, ihaleci `bidder`. */
function teamTable(bidder: number, now: number): BatakState {
  let s = waitingTable('p0', 'P0');
  for (const i of [1, 2, 3]) s = applyAction(s, { type: 'sit', name: `P${i}`, seat: i }, `p${i}`, now, rng);
  s = applyAction(s, { type: 'begin', mode: 'team', rounds: 3, fillBots: true }, 'p0', now, rng);
  while (s.phase === 'bidding') {
    const w = s.bidTurn;
    s = applyAction(s, { type: 'bid', amount: w === bidder ? 13 : (s.high || w !== s.dealer ? 0 : minBidFor(s)) }, `p${w}`, now, rng);
  }
  if (dummyOf(s) !== -1 || redact(s).hands.flat().some((c) => c >= 0)) fails.push('koz seçilmeden el açıldı');
  return applyAction(s, { type: 'trump', suit: Math.floor(rng() * 4) as Suit }, `p${bidder}`, now, rng);
}
// İhale tabanı ve kozla çıkma: eşlide en az 8 ve ilk elden koz serbest; teklide en az 5 (dağıtana kalırsa 4) ve koz düşmeden kozla çıkılmaz.
let leadChecks = 0;
for (let g = 0; g < 200; g++) {
  const team = g % 2 === 1, now = 1_000;
  let s = waitingTable('p0', 'P0');
  for (const i of [1, 2, 3]) s = applyAction(s, { type: 'sit', name: `P${i}`, seat: i }, `p${i}`, now, rng);
  s = applyAction(s, { type: 'begin', mode: team ? 'team' : 'single', rounds: 3, fillBots: true }, 'p0', now, rng);
  const bid = (amount: number) => applyAction(s, { type: 'bid', amount }, `p${s.bidTurn}`, now, rng);
  while (s.bidTurn !== s.dealer) {
    const floor = team ? 8 : 5;
    if (!throws(() => bid(floor - 1)) || throws(() => bid(floor))) fails.push(`ihale tabanı yanlış (${team ? 'eşli' : 'tekli'})`);
    s = bid(0);
  }
  const floor = team ? 8 : 4;
  if (!throws(() => bid(0)) || !throws(() => bid(floor - 1))) fails.push('dağıtan tabanın altında kaldı');
  s = bid(floor);
  const lead = s.dealer, trump = suitOf(s.hands[lead][0]);
  s = applyAction(s, { type: 'trump', suit: trump }, `p${lead}`, now, rng);
  const card = s.hands[lead].find((c) => suitOf(c) === trump) as number;
  const onlyTrumps = s.hands[lead].every((c) => suitOf(c) === trump);
  const blocked = throws(() => applyAction(s, { type: 'play', card }, `p${lead}`, now, rng));
  if (blocked !== (!team && !onlyTrumps)) fails.push(`kozla çıkma yanlış (${team ? 'eşli' : 'tekli'})`);
  leadChecks++;
}
for (let g = 0; g < 200; g++) {
  const bidder = g % 4, dummy = partnerOf(bidder);
  let now = 1_000;
  let s = teamTable(bidder, now);
  dummyHands++;
  while (s.phase === 'playing' || s.phase === 'trickEnd') {
    if (s.phase === 'trickEnd') { now = s.nextAt; s = tick(s, now, rng); continue; }
    if (dummyOf(s) !== dummy) fails.push('yer eli yanlış koltukta');
    // Herkes (izleyici dahil) yalnızca yer elini görür; oyuncu ayrıca kendi elini.
    for (const who of ['p0', 'p1', 'p2', 'p3', 'izleyici']) {
      publicView(s, who).hands.forEach((h, i) => {
        const open = i === dummy || who === `p${i}`;
        if (open ? !same(h, s.hands[i]) : h.some((c) => c >= 0)) fails.push(`görünüm hatası: ${who} → ${i}`);
      });
    }
    const seat = s.turn, by = controllerOf(s, seat);
    if (by !== (seat === dummy ? bidder : seat) || moverOf(s) !== by) fails.push('oynatan yanlış');
    if (s.deadline !== now + TURN_MS) fails.push('süre kurulmadı');
    const legal = legalCards(s, seat);
    const card = legal[Math.floor(rng() * legal.length)];
    for (let i = 0; i < 4; i++) {
      if (i !== by && !throws(() => applyAction(s, { type: 'play', card }, `p${i}`, now, rng))) fails.push('başkası oynayabildi');
    }
    if (seat === dummy) {
      dummyPlays++;
      const own = s.hands[bidder][0];
      if (own !== undefined && !throws(() => applyAction(s, { type: 'play', card: own }, `p${bidder}`, now, rng))) fails.push('yer eli sırasında kendi kartını attı');
    }
    const n = applyAction(s, { type: 'play', card }, `p${by}`, now, rng);
    if (n.trick[n.trick.length - 1].seat !== seat || n.hands[seat].includes(card)) fails.push('kart yanlış elden çıktı');
    s = n;
  }
  if (s.phase !== 'handEnd') fails.push(`eşli el bitmedi: ${s.phase}`);
}
// Yer eli sırasındayken ihaleci kalkar, süresini kaçırır, yerine biri oturur: masa hiç kilitlenmez.
for (let g = 0; g < 40; g++) {
  let now = 1_000;
  const bidder = g % 4, dummy = partnerOf(bidder);
  let s = teamTable(bidder, now);
  while (s.turn !== dummy) {
    if (s.phase === 'trickEnd') { now = s.nextAt; s = tick(s, now, rng); continue; }
    s = applyAction(s, { type: 'play', card: legalCards(s, s.turn)[0] }, `p${controllerOf(s, s.turn)}`, now, rng);
  }
  let late = tick(s, s.deadline, rng);
  if (late.seats[bidder].idle !== 1 || late.seats[dummy].idle !== 0) fails.push('süre aşımı yanlış oyuncuya yazıldı');
  if (late.trick.length !== s.trick.length + 1) fails.push('süre dolunca yer eli oynanmadı');
  late = { ...s, seats: s.seats.map((x, i) => (i === bidder ? { ...x, auto: true, idle: 2 } : x)) };
  const back = applyAction(late, { type: 'resume' }, `p${bidder}`, now + AUTO_MS / 2, rng);
  if (back.deadline !== now + AUTO_MS / 2 + TURN_MS) fails.push('dönen ihalecinin süresi yenilenmedi');
  now += 500;
  const left = applyAction(s, { type: 'leave', userId: `p${bidder}` }, `p${bidder}`, now, rng);
  if (moverOf(left) !== dummy || left.deadline !== now + TURN_MS) fails.push('ihaleci kalkınca sıra ortağına geçmedi');
  applyAction(left, { type: 'play', card: legalCards(left, dummy)[0] }, `p${dummy}`, now, rng);
  const sat = applyAction(left, { type: 'sit', name: 'Yeni', seat: bidder }, 'yeni', now + 700, rng);
  if (moverOf(sat) !== bidder || sat.deadline !== now + 700 + TURN_MS) fails.push('yeni ihaleciye sıra geçmedi');
  const gone = applyAction(s, { type: 'leave', userId: `p${dummy}` }, `p${dummy}`, now, rng);
  if (moverOf(gone) !== bidder || gone.deadline !== s.deadline || gone.botAt !== s.botAt) fails.push('ortak kalkınca ihalecinin süresi bozuldu');
}
console.log(JSON.stringify({ leadChecks, teamHands, teamMadePct: Math.round((100 * teamMade) / teamHands), teamForced, dummyHands, dummyPlays, hands, madePct: Math.round((100 * made) / hands), multiRound, failCount: fails.length, fails: [...new Set(fails)].slice(0, 8) }, null, 1));
