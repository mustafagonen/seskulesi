/** Poker motoru: el değerlendirmeyi sınar, botlarla binlerce el oynatıp fiş ve kural tutarlılığını denetler. */
import { applyAction, buildPots, canAct, options, tick, waitingTable } from '../src/lib/games/poker/engine';
import { bestHand, bestScore, catOf, equityKnown, handName } from '../src/lib/games/poker/hand';
import type { PokerState } from '../src/lib/games/poker/types';

/** 160 oyun birbirinden bağımsızdır: SIM_PART=3/10 onda birini (3. dilimi) oynatır, dilimler aynı anda koşabilir. */
const [PART, PARTS] = (process.env.SIM_PART ?? '0/1').split('/').map(Number);
let seed = 11 + PART * 7919;
const rng = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const fails: string[] = [];
const fail = (m: string) => { if (fails.length < 40) fails.push(m); };

/* ───────── el değerlendirme ───────── */
const C = (t: string) => {
  const r = '23456789TJQKA'.indexOf(t[0]);
  const su = 'shdc'.indexOf(t[1]);
  return su * 13 + r;
};
const H = (s: string) => s.split(' ').map(C);
const cmp = (a: string, b: string) => Math.sign(bestScore(H(a)) - bestScore(H(b)));
const expect = (cond: boolean, m: string) => { if (!cond) fail('el: ' + m); };
expect(catOf(bestScore(H('As Ks Qs Js Ts 2d 3c'))) === 8 && handName(bestScore(H('As Ks Qs Js Ts 2d 3c'))) === 'Royal Floş', 'royal');
expect(catOf(bestScore(H('Ah 2d 3c 4s 5h Kd Kc'))) === 4, 'wheel straight');
expect(cmp('Ah 2d 3c 4s 5h 9d 9c', '6h 2d 3c 4s 5h 9d 9c') < 0, 'wheel < 6-high straight');
expect(cmp('Ah Ad Kc Ks 2h 3d 7c', 'Ah Ad Qc Qs Jh Td 7c') > 0, 'AAKK > AAQQ');
expect(cmp('Ah Ad Kc Ks Qh 3d 7c', 'Ah Ad Kc Ks Jh 3d 7c') > 0, 'two pair kicker');
expect(cmp('2h 2d 2c 3s 3h 4d 5c', 'Ah Ad Kc Ks Qh Qd 7c') > 0, 'full > two pair');
expect(catOf(bestScore(H('2h 2d 2c 3s 3h 3d 5c'))) === 6, 'two trips = full');
expect(handName(bestScore(H('2h 2d 2c 3s 3h 3d 5c'))) === 'Ful, 3 üstü 2', 'full name');
expect(catOf(bestScore(H('2h 5h 9h Jh Kh Ad Ac'))) === 5, 'flush over pair');
expect(cmp('Ah Kh 2h 3h 9h Qd Jc', 'Ah Qh 2h 3h 9h Kd Jc') > 0, 'flush kicker');
expect(cmp('Ts Js Qs Ks 9s Ad Ac', 'As Ks Qs Js Ts 2d 2c') < 0, 'sf < royal');
expect(cmp('7h 7d 7c 7s 2h 3d 4c', '7h 7d 7c 7s Ah 3d 4c') < 0, 'quads kicker');
expect(cmp('Ah Kd 9c 7s 5h 3d 2c', 'Ah Kd 9c 7s 4h 3d 2c') > 0, 'high card 5th kicker');
expect(bestHand(H('As Ks Qs Js Ts 2d 3c')).best.length === 5, 'best five');
const eq = equityKnown([H('Ah Ad'), H('Kh Kd')], [], 4000, rng);
expect(eq[0] > 0.77 && eq[0] < 0.86, `AA vs KK ~%82 (${eq[0].toFixed(3)})`);
const eq2 = equityKnown([H('Ah Kh'), H('Qd Qc')], H('2h 7h 9s'), 0, rng);
expect(eq2[0] > 0.45 && eq2[0] < 0.6, `AKs flush draw vs QQ (${eq2[0].toFixed(3)})`);

/* ───────── kör, artırma ve yan pot senaryoları ───────── */
{
  // Eksik all-in artırma, daha önce hamle yapan oyuncuya yeniden artırma hakkı vermez.
  let now = 1000;
  const base = waitingTable('a', 'A');
  base.seats[1] = { type: 'human', userId: 'b', name: 'B', idle: 0, stack: 0, invested: 0 };
  base.seats[2] = { type: 'human', userId: 'c', name: 'C', idle: 0, stack: 0, invested: 0 };
  let s = applyAction(base, { type: 'begin', mode: 'cash', size: 3, fillBots: false }, 'a', now, rng);
  const uid = (i: number) => s.seats[i].userId;
  // C'nin fişini azalt: eksik all-in kurgusu
  s.seats.forEach((x) => { x.stack = 2000; });
  const order: number[] = [];
  // Preflop: sıradaki görür, kalan görür, BB pas → flop
  let guard = 0;
  while (s.phase === 'betting' && s.street === 'preflop' && guard++ < 10) {
    order.push(s.turn);
    s = applyAction(s, { type: 'move', kind: options(s, s.turn).canCheck ? 'check' : 'call' }, uid(s.turn), now += 10, rng);
  }
  if (s.phase !== 'deal') fail(`senaryo: preflop sonrası deal bekleniyordu (${s.phase})`);
  s = tick(s, now += 2000, rng);
  if (s.board.length !== 3 || s.phase !== 'betting') fail('senaryo: flop açılmadı');
  // Flop: ilk oyuncu 100 bahis, ikinci all-in 140 olacak şekilde yığını ayarla, üçüncü görür → ilk oyuncu yalnızca görebilir
  const p1 = s.turn;
  s = applyAction(s, { type: 'move', kind: 'raise', to: 100 }, uid(p1), now += 10, rng);
  const p2 = s.turn;
  s.seats[p2].stack = 140;
  s = applyAction(s, { type: 'move', kind: 'allin' }, uid(p2), now += 10, rng);
  const p3 = s.turn;
  if (!options(s, p3).canRaise) fail('senaryo: hamle yapmamış oyuncu eksik all-in sonrası artırabilmeli');
  s = applyAction(s, { type: 'move', kind: 'call' }, uid(p3), now += 10, rng);
  if (s.turn !== p1) fail('senaryo: sıra ilk bahisçiye dönmeliydi');
  if (options(s, p1).canRaise) fail('senaryo: eksik all-in sonrası ilk bahisçi artıramamalı');
  let threw = false;
  try { applyAction(s, { type: 'move', kind: 'raise', to: 400 }, uid(p1), now += 10, rng); } catch { threw = true; }
  if (!threw) fail('senaryo: yasak artırma kabul edildi');
  s = applyAction(s, { type: 'move', kind: 'call' }, uid(p1), now += 10, rng);
  if (s.phase !== 'deal') fail('senaryo: tur kapanmalıydı');
  const pots = buildPots(s);
  const total = pots.reduce((a, p) => a + p.amount, 0);
  if (total !== s.pot) fail(`senaryo: potlar toplamı ${total} ≠ ${s.pot}`);
}

/* ───────── botlarla tam oyunlar ───────── */

let hands = 0, showdowns = 0, splits = 0, sidePots = 0, allinRuns = 0, bluffShows = 0, tournaments = 0, humanMoves = 0;
const cats = new Array(10).fill(0);

function checkCards(s: PokerState, tag: string) {
  const seen = new Set<number>();
  for (const c of [...s.holes.flat(), ...s.board, ...s.deck]) {
    if (c < 0 || c > 51) { fail(`${tag}: geçersiz kart ${c}`); return; }
    if (seen.has(c)) { fail(`${tag}: kart iki kez ${c}`); return; }
    seen.add(c);
  }
}

function chips(s: PokerState) { return s.seats.reduce((a, x) => a + x.stack, 0) + s.pot + s.bets.reduce((a, b) => a + b, 0); }

for (let g = 0; g < 160; g++) {
  if (Math.floor(g / 10) % PARTS !== PART) continue; // her dilimde bütün mod ve masa boyları bulunur
  const mode = g % 2 ? 'tournament' : 'cash';
  const size = 2 + (g % 5);
  let now = 1_000;
  let s: PokerState = applyAction(waitingTable('u', 'U'), { type: 'begin', mode, size, fillBots: true }, 'u', now, rng);
  const startTotal = chips(s);
  let guard = 0, deal = s.dealId;
  const maxHands = mode === 'cash' ? 60 : 400;
  while (s.phase !== 'finished' && guard++ < 60_000 && s.handNo <= maxHands) {
    const tag = `oyun ${g} el ${s.handNo} ${s.street}`;
    const before = s;
    const me = s.seats.findIndex((x) => x.userId === 'u');
    if (s.phase === 'betting' && s.turn === me && me >= 0 && rng() < 0.85) {
      // İnsan: rastgele ama geçerli hamle
      const o = options(s, me);
      const r = rng();
      let a: { type: 'move'; kind: 'fold' | 'check' | 'call' | 'raise' | 'allin'; to?: number };
      if (r < 0.15) a = { type: 'move', kind: o.canCheck ? 'check' : 'fold' };
      else if (r < 0.6) a = { type: 'move', kind: o.canCheck ? 'check' : 'call' };
      else if (r < 0.9 && o.canRaise) a = { type: 'move', kind: 'raise', to: o.minTo + Math.floor(rng() * (o.maxTo - o.minTo) * 0.3) };
      else if (o.canRaise || o.maxTo - s.bets[me] <= o.toCall) a = { type: 'move', kind: 'allin' };
      else a = { type: 'move', kind: 'call' };
      try { s = applyAction(s, a, 'u', now, rng); humanMoves++; } catch (e) { fail(`${tag}: geçerli hamle reddedildi ${JSON.stringify(a)} ${(e as Error).message}`); }
    } else {
      now += 700;
      s = tick(s, now, rng);
    }
    if (s === before) continue;
    if (s.dealId !== deal) { deal = s.dealId; hands++; }
    // Fiş korunumu
    const total = chips(s);
    const expected = mode === 'cash' ? s.seats.reduce((a, x) => a + x.invested, 0) - before.seats.reduce((a, x) => a + x.invested, 0) + chips(before) : startTotal;
    if (total !== expected) fail(`${tag}: fiş toplamı ${total} ≠ ${expected}`);
    if (s.seats.some((x) => x.stack < 0) || s.bets.some((b) => b < 0)) fail(`${tag}: eksi fiş`);
    s.bets.forEach((b, i) => { if (s.committed[i] < b) fail(`${tag}: committed < bet`); });
    checkCards(s, tag);
    if (s.phase === 'betting') {
      if (!canAct(s, s.turn)) fail(`${tag}: sıradaki oyuncu oynayamaz`);
      if (s.bets.some((b, i) => b > s.currentBet && !s.folded[i])) fail(`${tag}: bahis currentBet üstünde`);
    }
    if (s.phase === 'handEnd' && before.phase !== 'handEnd') {
      const r = s.result!;
      const potSum = r.pots.reduce((a, p) => a + p.amount, 0);
      const committed = s.committed.reduce((a, b) => a + b, 0);
      if (potSum !== committed) fail(`${tag}: pot ${potSum} ≠ konulan ${committed}`);
      const netSum = r.net.reduce((a, b) => a + b, 0);
      if (netSum !== 0) fail(`${tag}: net toplamı ${netSum}`);
      if (!r.uncontested) {
        showdowns++;
        if (r.pots.length > 1) sidePots++;
        if (r.pots.some((p) => p.winners.length > 1)) splits++;
        if (s.board.length !== 5) fail(`${tag}: showdown'da board ${s.board.length}`);
        for (const p of r.pots) {
          const sc = p.eligible.map((i) => bestScore([...s.holes[i], ...s.board]));
          const top = Math.max(...sc);
          const w = p.eligible.filter((_, k) => sc[k] === top);
          if (w.join() !== p.winners.join()) fail(`${tag}: yanlış kazanan ${p.winners} (doğrusu ${w})`);
          cats[catOf(top)]++;
        }
        if (before.phase === 'deal' && before.shown.some(Boolean)) allinRuns++;
      } else if (s.shown.some(Boolean)) bluffShows++;
    }
  }
  if (mode === 'tournament') {
    if (s.phase !== 'finished') fail(`oyun ${g}: turnuva bitmedi (el ${s.handNo})`);
    else {
      tournaments++;
      const places = s.seats.filter((x) => x.type !== 'open').map((x) => x.place).sort((a, b) => (a ?? 99) - (b ?? 99));
      const ok = places.every((p, i) => p === i + 1);
      // İnsan erken elenirse kalan botlar yığına göre sıralanır.
      if (!ok) fail(`oyun ${g}: sıralama ${places.join(',')}`);
    }
  }
  if (guard >= 60_000) fail(`oyun ${g}: takıldı (${s.phase} ${s.street} sıra ${s.turn})`);
}

/* ───────── koltuk devralma ───────── */
{
  let now = 1000;
  let s = applyAction(waitingTable('u', 'U'), { type: 'begin', mode: 'cash', size: 6, fillBots: true }, 'u', now, rng);
  const bot = s.seats.findIndex((x) => x.type === 'bot');
  const stack = s.seats[bot].stack;
  const hole = s.holes[bot];
  s = applyAction(s, { type: 'sit', name: 'V', seat: bot }, 'v', now += 10, rng);
  if (s.seats[bot].userId !== 'v' || s.seats[bot].stack !== stack || s.holes[bot] !== hole && s.holes[bot].join() !== hole.join()) fail('devralma: koltuk/kartlar korunmadı');
  s = applyAction(s, { type: 'leave', userId: 'v' }, 'v', now += 10, rng);
  if (s.seats[bot].type !== 'bot') fail('ayrılma: yerine bot gelmedi');
  s = applyAction(s, { type: 'leave', userId: 'u' }, 'u', now += 10, rng);
  if (s.seats.some((x) => x.type === 'human')) fail('ayrılma: insan kaldı');
}

console.log({ hands, showdowns, sidePots, splits, allinRuns, bluffShows, tournaments, humanMoves, cats: cats.join(' ') });
if (fails.length) { console.log('HATALAR:\n' + fails.join('\n')); process.exit(1); }
console.log('poker motoru tamam');
