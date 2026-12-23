import { botMove } from './bot';
import { bestHand, handName, type Rng } from './hand';
import type { HandLog, MoveKind, PokerAction, PokerMode, PokerSeat, PokerState, PotShare, Street } from './types';

export type { Rng };

export const MAX_SEATS = 6;
export const TURN_MS = 25_000;
/** Uzaktaki oyuncunun yerine pas/fold yapılana kadar beklenen süre. */
export const AUTO_MS = 3_000;
/** Bahis turu kapandıktan sonra sıradaki kartlar açılmadan önce. */
export const DEAL_MS = 1_000;
/** Herkes all-in iken kartlar arasında bekleme (gerilim). */
export const RUNOUT_MS = 2_200;
export const UNCONTESTED_MS = 3_800;
export const SHOWDOWN_MS = 7_000;

export const CASH_BLINDS: [number, number] = [10, 20];
export const CASH_BUYIN = 2_000;
export const TOUR_STACK = 1_500;
export const TOUR_LEVEL_HANDS = 8;
export const LEVELS: [number, number][] = [
  [10, 20], [15, 30], [25, 50], [50, 100], [75, 150], [100, 200], [150, 300], [200, 400], [300, 600], [500, 1000], [800, 1600], [1000, 2000],
];
export const BOT_NAMES = ['Rıza', 'Leyla', 'Tarık', 'Sevim', 'Cenk', 'Melis', 'Doğan', 'Yeşim', 'Haluk'];
export const SUIT_SYMBOL = ['♠', '♥', '♦', '♣'];

const STREETS: Street[] = ['preflop', 'flop', 'turn', 'river'];
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const fail = (m: string): never => { throw new Error(m); };

const emptySeat = (): PokerSeat => ({ type: 'open', userId: '', name: '', idle: 0, stack: 0, invested: 0 });

export function waitingTable(hostId: string, name: string): PokerState {
  const seats = Array.from({ length: MAX_SEATS }, emptySeat);
  seats[0] = { type: 'human', userId: hostId, name, idle: 0, stack: 0, invested: 0 };
  const n = MAX_SEATS;
  return {
    gameId: 'poker', version: 0, updatedAt: 0, mode: 'cash', phase: 'lobby', hostId, seats,
    holes: Array.from({ length: n }, () => []), deck: [], board: [], burned: 0, dealId: 0, handNo: 0,
    button: 0, sbSeat: -1, bbSeat: -1, sb: CASH_BLINDS[0], bb: CASH_BLINDS[1], level: 0, street: 'preflop',
    inHand: new Array(n).fill(false), folded: new Array(n).fill(false), allIn: new Array(n).fill(false),
    bets: new Array(n).fill(0), committed: new Array(n).fill(0), pot: 0, turn: -1, currentBet: 0, minRaise: CASH_BLINDS[1],
    lastAggressor: -1, acted: new Array(n).fill(false), last: new Array(n).fill(null), shown: new Array(n).fill(false),
    result: null, log: [], buyIn: CASH_BUYIN, levelHands: TOUR_LEVEL_HANDS, deadline: 0, botAt: 0, nextAt: 0, lastText: '', flash: null,
  };
}

export function normalizeState(s: PokerState): PokerState {
  const base = waitingTable(s.hostId ?? '', '');
  return { ...base, ...s };
}

export const seatOf = (s: PokerState, userId: string) => s.seats.findIndex((x) => x.type === 'human' && x.userId === userId);
export const humanCount = (s: PokerState) => s.seats.filter((x) => x.type === 'human').length;
export const holeOpen = (h?: number[]) => !!h && h.length > 0 && h.every((c) => c >= 0);
export const live = (s: PokerState, i: number) => s.inHand[i] && !s.folded[i];
export const canAct = (s: PokerState, i: number) => live(s, i) && !s.allIn[i];
export const liveSeats = (s: PokerState) => s.seats.map((_, i) => i).filter((i) => live(s, i));
export const potTotal = (s: PokerState) => s.pot + s.bets.reduce((a, b) => a + b, 0);
export const bare = (n: string) => n.replace(/\s*\(Bot\)$/, '');

/* ───────── kural yardımcıları ───────── */

export interface Options {
  toCall: number;
  canCheck: boolean;
  /** Görmek için gereken (yığından fazlaysa yığın kadar). */
  callAmt: number;
  canRaise: boolean;
  /** Artırmada toplam bahis için en az / en çok. */
  minTo: number;
  maxTo: number;
}

/** Sıradaki oyuncunun seçenekleri. */
export function options(s: PokerState, seat: number): Options {
  const toCall = Math.max(0, s.currentBet - s.bets[seat]);
  const stack = s.seats[seat]?.stack ?? 0;
  const maxTo = s.bets[seat] + stack;
  // Eksik (tam artırma sayılmayan) bir all-in, daha önce hamle yapmış oyuncuya yeniden artırma hakkı vermez.
  const canRaise = !s.acted[seat] && stack > toCall && othersCanCall(s, seat);
  const minTo = Math.min(maxTo, s.currentBet + Math.max(s.minRaise, s.bb));
  return { toCall, canCheck: toCall === 0, callAmt: Math.min(toCall, stack), canRaise, minTo, maxTo };
}

/** Artırmanın bir anlamı var mı: karşılık verebilecek başka oyuncu kaldı mı. */
function othersCanCall(s: PokerState, seat: number) {
  return s.seats.some((_, i) => i !== seat && canAct(s, i));
}

function nextIndex(s: PokerState, from: number, pred: (i: number) => boolean) {
  const n = s.seats.length;
  for (let k = 1; k <= n; k++) { const i = (from + k + n) % n; if (pred(i)) return i; }
  return -1;
}

/** Sırada kim var: hamle yapmamış ya da bahsi geride kalan, all-in olmayan ilk oyuncu. */
function findNext(s: PokerState, from: number) {
  const actors = s.seats.map((_, i) => i).filter((i) => canAct(s, i));
  return nextIndex(s, from, (i) => {
    if (!canAct(s, i)) return false;
    const behind = s.bets[i] < s.currentBet;
    // Tek başına kalan (diğerleri all-in) oyuncu bahsi eşitse beklenmez.
    if (actors.length <= 1 && !behind) return false;
    return !s.acted[i] || behind;
  });
}

/* ───────── zamanlayıcı ───────── */

function arm(s: PokerState, now: number, rng: Rng) {
  s.deadline = 0; s.botAt = 0;
  if (s.phase !== 'betting' || s.turn < 0) return;
  const x = s.seats[s.turn];
  if (x.type === 'bot') {
    // Botlar düşünür gibi bekler; büyük kararlar daha uzun sürer.
    const big = s.currentBet - s.bets[s.turn] > s.bb * 6;
    s.botAt = now + 900 + Math.floor(rng() * 1300) + (big ? 900 : 0);
  } else s.deadline = now + (x.auto ? AUTO_MS : TURN_MS);
}

/* ───────── el akışı ───────── */

function shuffle(rng: Rng) {
  const d = Array.from({ length: 52 }, (_, i) => i);
  for (let i = 51; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
  return d;
}

function post(s: PokerState, seat: number, amount: number, kind: MoveKind, now: number) {
  const x = s.seats[seat];
  const a = Math.min(amount, x.stack);
  x.stack -= a; s.bets[seat] += a; s.committed[seat] += a;
  if (x.stack === 0) s.allIn[seat] = true;
  s.last[seat] = { kind, to: s.bets[seat], at: now };
}

const playing = (x: PokerSeat) => x.type !== 'open' && !x.out;

function startHand(s: PokerState, now: number, rng: Rng) {
  const n = s.seats.length;
  if (s.mode === 'cash') {
    // Nakit oyunda fişi biten yeniden alır (oyun parası).
    for (const x of s.seats) {
      if (x.type === 'open') continue;
      if (x.stack < s.bb) { x.invested += s.buyIn - x.stack; x.stack = s.buyIn; }
    }
  }
  s.handNo++;
  if (s.mode === 'tournament') {
    s.level = Math.min(LEVELS.length - 1, Math.floor((s.handNo - 1) / s.levelHands));
    [s.sb, s.bb] = LEVELS[s.level];
  }
  const eligible = (i: number) => playing(s.seats[i]) && s.seats[i].stack > 0;
  if (s.mode === 'cash' && s.seats.filter((_, i) => eligible(i)).length < 2) {
    // Nakit masada oyuncular kalktıysa boş koltuklara bot oturur; oyun sürer.
    s.seats = s.seats.map((x) => (x.type === 'open' ? botSeat(freeBotName(s, rng), s.buyIn, s.buyIn, rng) : x));
  }
  const count = s.seats.filter((_, i) => eligible(i)).length;
  if (count < 2) {
    s.phase = 'finished'; s.turn = -1; s.deadline = 0; s.botAt = 0; s.nextAt = 0;
    s.lastText = 'Masada yeterli oyuncu kalmadı.';
    return;
  }
  // Düğme her elde soldaki oyuncuya geçer; ilk elde rastgele.
  s.button = s.handNo === 1 ? nextIndex(s, Math.floor(rng() * n) - 1, eligible) : nextIndex(s, s.button, eligible);
  const heads = count === 2;
  s.sbSeat = heads ? s.button : nextIndex(s, s.button, eligible);
  s.bbSeat = nextIndex(s, s.sbSeat, eligible);

  s.deck = shuffle(rng);
  s.holes = Array.from({ length: n }, () => []);
  s.inHand = s.seats.map((_, i) => eligible(i));
  // Kartlar küçük körden başlayarak birer birer dağıtılır.
  for (let k = 0; k < 2; k++) {
    let i = s.sbSeat;
    for (let c = 0; c < count; c++) { s.holes[i].push(s.deck.shift() as number); i = nextIndex(s, i, eligible); }
  }
  s.board = []; s.burned = 0; s.pot = 0; s.street = 'preflop';
  s.folded = new Array(n).fill(false); s.allIn = new Array(n).fill(false);
  s.bets = new Array(n).fill(0); s.committed = new Array(n).fill(0);
  s.acted = new Array(n).fill(false); s.last = new Array(n).fill(null); s.shown = new Array(n).fill(false);
  s.result = null; s.flash = null; s.dealId++;
  post(s, s.sbSeat, s.sb, 'sb', now);
  post(s, s.bbSeat, s.bb, 'bb', now);
  s.currentBet = s.bb; s.minRaise = s.bb; s.lastAggressor = s.bbSeat;
  s.phase = 'betting';
  s.lastText = `${s.handNo}. el · körler ${s.sb}/${s.bb}`;
  // Heads-up'ta düğme (küçük kör) önce konuşur; diğerlerinde büyük körün solundaki.
  s.turn = findNext(s, heads ? (s.sbSeat - 1 + n) % n : s.bbSeat);
  if (s.turn < 0) { closeRound(s, now); return; }
  arm(s, now, rng);
}

/** Karşılanmayan bahsin fazlası sahibine döner. */
function returnUncalled(s: PokerState) {
  const max = Math.max(...s.bets);
  if (max <= 0) return;
  const top = s.bets.map((b, i) => (b === max ? i : -1)).filter((i) => i >= 0);
  if (top.length !== 1) return;
  const w = top[0];
  const second = Math.max(0, ...s.bets.filter((_, i) => i !== w));
  const back = max - second;
  if (back <= 0) return;
  s.bets[w] -= back; s.committed[w] -= back; s.seats[w].stack += back;
  if (s.seats[w].stack > 0) s.allIn[w] = false;
}

function collect(s: PokerState) {
  returnUncalled(s);
  s.pot += s.bets.reduce((a, b) => a + b, 0);
  s.bets = s.bets.map(() => 0);
}

function closeRound(s: PokerState, now: number) {
  collect(s);
  s.turn = -1; s.currentBet = 0; s.minRaise = s.bb; s.acted = s.acted.map(() => false);
  s.deadline = 0; s.botAt = 0;
  if (liveSeats(s).length === 1) { winUncontested(s, now); return; }
  const actors = s.seats.filter((_, i) => canAct(s, i)).length;
  if (s.street === 'river') { showdown(s, now); return; }
  s.phase = 'deal';
  if (actors < 2) {
    // Kimse bahis yapamıyor: kartlar açılır ve kalan kartlar tek tek gelir.
    for (const i of liveSeats(s)) s.shown[i] = true;
    s.nextAt = now + RUNOUT_MS;
    s.lastText = 'All-in! Kartlar açıldı.';
  } else s.nextAt = now + DEAL_MS;
}

function dealNext(s: PokerState, now: number, rng: Rng) {
  const idx = STREETS.indexOf(s.street);
  const street = STREETS[idx + 1];
  s.deck.shift(); s.burned++;
  const count = street === 'flop' ? 3 : 1;
  for (let k = 0; k < count; k++) s.board.push(s.deck.shift() as number);
  s.street = street;
  s.last = s.last.map((m) => (m && (m.kind === 'fold' || m.kind === 'allin') ? m : null));
  const actors = s.seats.filter((_, i) => canAct(s, i)).length;
  const label = street === 'flop' ? 'Flop' : street === 'turn' ? 'Turn' : 'River';
  s.lastText = `${label} açıldı.`;
  if (actors >= 2) {
    s.phase = 'betting';
    s.turn = findNext(s, s.button);
    arm(s, now, rng);
    return;
  }
  if (street === 'river') { showdown(s, now); return; }
  s.phase = 'deal'; s.nextAt = now + RUNOUT_MS;
}

/** Yan potlar: herkesin koyduğu miktara göre katmanlar. */
export function buildPots(s: PokerState): { amount: number; eligible: number[] }[] {
  const levels = [...new Set(s.committed.filter((c) => c > 0))].sort((a, b) => a - b);
  const pots: { amount: number; eligible: number[] }[] = [];
  let prev = 0;
  for (const L of levels) {
    let amount = 0;
    for (const c of s.committed) amount += Math.min(c, L) - Math.min(c, prev);
    const eligible = s.seats.map((_, i) => i).filter((i) => live(s, i) && s.committed[i] >= L);
    prev = L;
    if (amount <= 0) continue;
    const last = pots[pots.length - 1];
    if (!eligible.length) { if (last) last.amount += amount; continue; }
    if (last && last.eligible.length === eligible.length && last.eligible.every((x, k) => x === eligible[k])) last.amount += amount;
    else pots.push({ amount, eligible });
  }
  return pots;
}

/** Bölünen potta artan fiş düğmenin solundaki ilk kazanana gider. */
function splitOrder(s: PokerState, winners: number[]) {
  const n = s.seats.length;
  return [...winners].sort((a, b) => ((a - s.button - 1 + n) % n) - ((b - s.button - 1 + n) % n));
}

function finishHand(s: PokerState, pots: PotShare[], uncontested: boolean, names: (string | null)[], now: number) {
  const won = s.seats.map(() => 0);
  for (const p of pots) {
    const order = splitOrder(s, p.winners);
    const share = Math.floor(p.amount / order.length);
    let rest = p.amount - share * order.length;
    for (const w of order) { const add = share + (rest > 0 ? 1 : 0); if (rest > 0) rest--; won[w] += add; }
  }
  won.forEach((v, i) => { s.seats[i].stack += v; });
  const net = s.committed.map((c, i) => won[i] - c);
  s.result = { pots, net, uncontested, names };
  s.pot = 0; s.bets = s.bets.map(() => 0);
  s.phase = 'handEnd'; s.turn = -1; s.deadline = 0; s.botAt = 0;
  s.nextAt = now + (uncontested ? UNCONTESTED_MS : SHOWDOWN_MS + (pots.length - 1) * 1_400);
  const main = pots[0];
  const winners = [...new Set(pots.flatMap((p) => p.winners))];
  const amount = pots.reduce((a, p) => a + p.amount, 0);
  const who = winners.map((w) => bare(s.seats[w].name)).join(' & ');
  s.lastText = uncontested ? `${who} potu aldı (${amount}).` : `${who} kazandı: ${main.hand}.`;
  const log: HandLog = { hand: s.handNo, board: [...s.board], winners, amount, name: uncontested ? '' : main.hand, net };
  s.log = [...s.log, log].slice(-40);
}

function winUncontested(s: PokerState, now: number) {
  collect(s);
  const w = liveSeats(s)[0];
  const amount = s.pot;
  finishHand(s, [{ amount, eligible: [w], winners: [w], hand: '', best: [] }], true, s.seats.map(() => null), now);
}

function showdown(s: PokerState, now: number) {
  collect(s);
  const alive = liveSeats(s);
  for (const i of alive) s.shown[i] = true;
  const scores = s.seats.map((_, i) => (alive.includes(i) ? bestHand([...s.holes[i], ...s.board]) : null));
  const pots: PotShare[] = buildPots(s).map((p) => {
    const top = Math.max(...p.eligible.map((i) => scores[i]?.score ?? -1));
    const winners = p.eligible.filter((i) => (scores[i]?.score ?? -1) === top);
    return { amount: p.amount, eligible: p.eligible, winners, hand: handName(top), best: scores[winners[0]]?.best ?? [] };
  });
  finishHand(s, pots, false, scores.map((x) => (x ? handName(x.score) : null)), now);
}

function endHand(s: PokerState, now: number, rng: Rng) {
  if (s.mode === 'tournament') {
    const alive = s.seats.map((x, i) => ({ x, i })).filter(({ x }) => playing(x));
    const busted = alive.filter(({ x }) => x.stack <= 0).sort((a, b) => s.committed[b.i] - s.committed[a.i]);
    const remain = alive.length - busted.length;
    busted.forEach(({ x }, k) => { x.out = true; x.place = remain + 1 + k; x.auto = false; });
    const left = s.seats.map((x, i) => ({ x, i })).filter(({ x }) => playing(x));
    const humansLeft = left.some(({ x }) => x.type === 'human');
    if (left.length <= 1 || !humansLeft) {
      left.sort((a, b) => b.x.stack - a.x.stack).forEach(({ x }, k) => { x.place = k + 1; });
      s.phase = 'finished'; s.turn = -1; s.deadline = 0; s.botAt = 0; s.nextAt = 0;
      const champ = left[0];
      s.lastText = champ ? `${bare(champ.x.name)} turnuvayı kazandı!` : 'Turnuva bitti.';
      return;
    }
  }
  startHand(s, now, rng);
}

function doMove(s: PokerState, seat: number, kind: 'fold' | 'check' | 'call' | 'raise' | 'allin', to: number | undefined, now: number, rng: Rng) {
  const o = options(s, seat);
  const x = s.seats[seat];
  const name = bare(x.name);
  const raiseTo = (target: number, label: MoveKind) => {
    const add = target - s.bets[seat];
    x.stack -= add; s.bets[seat] = target; s.committed[seat] += add;
    if (x.stack === 0) s.allIn[seat] = true;
    const size = target - s.currentBet;
    if (size >= s.minRaise) {
      // Tam artırma: herkes yeniden konuşur.
      s.minRaise = size; s.lastAggressor = seat;
      s.acted = s.acted.map((v, i) => (i === seat ? v : false));
    }
    if (target > s.currentBet) s.currentBet = target;
    s.last[seat] = { kind: x.stack === 0 ? 'allin' : label, to: target, at: now };
  };
  switch (kind) {
    case 'fold':
      s.folded[seat] = true; s.holes[seat] = [];
      s.last[seat] = { kind: 'fold', to: s.bets[seat], at: now };
      s.lastText = `${name} çekildi.`;
      break;
    case 'check':
      if (!o.canCheck) fail('Pas geçemezsin; görmen ya da çekilmen gerek.');
      s.last[seat] = { kind: 'check', to: s.bets[seat], at: now };
      s.lastText = `${name} pas.`;
      break;
    case 'call': {
      if (o.toCall === 0) fail('Görülecek bahis yok.');
      const a = o.callAmt;
      x.stack -= a; s.bets[seat] += a; s.committed[seat] += a;
      if (x.stack === 0) s.allIn[seat] = true;
      s.last[seat] = { kind: x.stack === 0 ? 'allin' : 'call', to: s.bets[seat], at: now };
      s.lastText = `${name} gördü (${s.bets[seat]}).`;
      break;
    }
    case 'raise': {
      if (!o.canRaise) fail('Şu an artıramazsın.');
      const target = Math.floor(Number(to));
      if (!Number.isFinite(target)) fail('Geçersiz miktar.');
      if (target >= o.maxTo) { raiseTo(o.maxTo, s.currentBet ? 'raise' : 'bet'); s.lastText = `${name} ALL-IN (${o.maxTo})!`; break; }
      if (target < o.minTo) fail(`En az ${o.minTo} olmalı.`);
      raiseTo(target, s.currentBet ? 'raise' : 'bet');
      s.lastText = `${name} ${s.last[seat]?.kind === 'bet' ? 'bahis' : 'artırdı'}: ${target}.`;
      break;
    }
    case 'allin': {
      if (x.stack <= 0) fail('Fişin yok.');
      if (o.maxTo > s.currentBet && !o.canRaise && o.maxTo - s.bets[seat] > o.toCall) fail('Yalnızca görebilir ya da çekilebilirsin.');
      if (o.maxTo <= s.currentBet) {
        const a = x.stack;
        s.bets[seat] += a; s.committed[seat] += a; x.stack = 0; s.allIn[seat] = true;
        s.last[seat] = { kind: 'allin', to: s.bets[seat], at: now };
      } else raiseTo(o.maxTo, 'allin');
      s.lastText = `${name} ALL-IN (${s.bets[seat]})!`;
      break;
    }
  }
  s.acted[seat] = true;
  if (liveSeats(s).length === 1) winUncontested(s, now);
  else {
    const next = findNext(s, seat);
    if (next < 0) closeRound(s, now);
    else { s.turn = next; arm(s, now, rng); }
  }
  if (s.phase === 'handEnd') maybeBotShow(s, now, rng);
}

type Move = { kind: 'fold' | 'check' | 'call' | 'raise' | 'allin'; to?: number };

/** Bot ya da otomatik hamleyi her durumda geçerli bir hamleye çevirir. */
export function legalize(s: PokerState, seat: number, m: Move): Move {
  const o = options(s, seat);
  const passive = (): Move => (o.canCheck ? { kind: 'check' } : { kind: 'call' });
  switch (m.kind) {
    case 'fold': return o.canCheck ? { kind: 'check' } : m;
    case 'check': return o.canCheck ? m : { kind: 'fold' };
    case 'call': return o.toCall > 0 ? m : { kind: 'check' };
    case 'raise': {
      if (!o.canRaise) return passive();
      const to = Math.max(o.minTo, Math.min(o.maxTo, Math.floor(Number(m.to) || o.minTo)));
      return to >= o.maxTo ? { kind: 'allin' } : { kind: 'raise', to };
    }
    case 'allin': {
      if (o.maxTo - s.bets[seat] > o.toCall && !o.canRaise) return passive();
      return m;
    }
  }
}

/* ───────── otomatik hamleler ───────── */

function autoMove(s: PokerState, seat: number, now: number, rng: Rng) {
  const x = s.seats[seat];
  if (x.type === 'bot') {
    const m = legalize(s, seat, botMove(s, seat, rng));
    doMove(s, seat, m.kind, m.to, now, rng);
    return;
  }
  // Süresi dolan ya da uzaktaki oyuncu: pas geçebiliyorsa pas, yoksa çekilir.
  doMove(s, seat, options(s, seat).canCheck ? 'check' : 'fold', undefined, now, rng);
}

function bumpVersion(s: PokerState, now: number) { s.version++; s.updatedAt = now; return s; }

/** Zamanı gelen bot hamlesi, süre aşımı ve faz geçişleri. Bir adım ilerletir. */
export function tick(state: PokerState, now: number, rng: Rng = Math.random): PokerState {
  const due = (() => {
    switch (state.phase) {
      case 'betting': {
        const a = state.turn;
        if (a < 0) return false;
        return state.seats[a].type === 'bot' ? !!state.botAt && now >= state.botAt : !!state.deadline && now >= state.deadline;
      }
      case 'deal': case 'handEnd': return now >= state.nextAt;
      default: return false;
    }
  })();
  if (!due) return state;
  const s = clone(state);
  switch (s.phase) {
    case 'deal': dealNext(s, now, rng); break;
    case 'handEnd': endHand(s, now, rng); break;
    case 'betting': {
      const a = s.turn;
      const x = s.seats[a];
      if (x.type === 'human') {
        x.idle++;
        if (x.idle >= 2) x.auto = true;
      }
      autoMove(s, a, now, rng);
      break;
    }
  }
  return bumpVersion(s, now);
}

/** Terk edilmiş masaları kapatır, süresi gelen adımları ilerletir. */
export function settle(state: PokerState, now: number, updatedAt: number, rng: Rng = Math.random): PokerState | 'keep' | 'drop' {
  if (!humanCount(state)) return 'drop';
  if (state.phase === 'lobby') return now - updatedAt > 15 * 60_000 ? 'drop' : 'keep';
  if (state.phase === 'finished') return now - updatedAt > 90_000 ? 'drop' : 'keep';
  if (now - updatedAt > 20 * 60_000) return 'drop';
  let s = state;
  for (let i = 0; i < 12; i++) {
    const n = tick(s, now, rng);
    if (n === s) break;
    s = n;
  }
  return s === state ? 'keep' : s;
}

/* ───────── oyuncu hamleleri ───────── */

function botSeat(name: string, stack: number, invested: number, rng: Rng): PokerSeat {
  return { type: 'bot', userId: '', name: `${name} (Bot)`, idle: 0, stack, invested, style: Math.floor(rng() * 4) };
}

function freeBotName(s: PokerState, rng: Rng) {
  const used = new Set(s.seats.map((x) => bare(x.name)));
  const free = BOT_NAMES.filter((n) => !used.has(n));
  const pool = free.length ? free : BOT_NAMES;
  return pool[Math.floor(rng() * pool.length)];
}

function passHost(s: PokerState, userId: string) {
  if (s.hostId !== userId) return;
  const next = s.seats.find((x) => x.type === 'human' && x.userId !== userId);
  if (next) s.hostId = next.userId;
}

function resetForGame(s: PokerState, rng: Rng) {
  const stack = s.mode === 'cash' ? s.buyIn : TOUR_STACK;
  for (const x of s.seats) {
    if (x.type === 'open') { Object.assign(x, emptySeat()); continue; }
    x.stack = stack; x.invested = s.mode === 'cash' ? stack : 0; x.out = false; delete x.place; x.idle = 0; x.auto = false;
    if (x.type === 'bot' && x.style === undefined) x.style = Math.floor(rng() * 4);
  }
  const n = s.seats.length;
  s.handNo = 0; s.level = 0; s.log = []; s.result = null; s.flash = null; s.button = 0;
  [s.sb, s.bb] = s.mode === 'cash' ? CASH_BLINDS : LEVELS[0];
  s.holes = Array.from({ length: n }, () => []);
  s.inHand = new Array(n).fill(false); s.folded = new Array(n).fill(false); s.allIn = new Array(n).fill(false);
  s.bets = new Array(n).fill(0); s.committed = new Array(n).fill(0); s.acted = new Array(n).fill(false);
  s.last = new Array(n).fill(null); s.shown = new Array(n).fill(false);
}

export function applyAction(state: PokerState, action: PokerAction, userId: string, now: number, rng: Rng = Math.random): PokerState {
  if (action.type === 'hurry') {
    if (seatOf(state, userId) < 0) fail('Bu masada yerin yok.');
    return tick(state, now, rng);
  }
  const s = clone(state);
  const me = seatOf(s, userId);

  switch (action.type) {
    case 'join': {
      if (me >= 0) return state;
      if (s.phase !== 'lobby') fail('Oyun başladı; boş koltuğa ya da bir botun yerine oturabilirsin.');
      const i = s.seats.findIndex((x) => x.type === 'open');
      if (i < 0) fail('Masa dolu.');
      s.seats[i] = { type: 'human', userId, name: action.name, idle: 0, stack: 0, invested: 0 };
      break;
    }
    case 'sit': {
      if (me >= 0) fail('Zaten masadasın.');
      const lobby = s.phase === 'lobby';
      // Oyun sürerken: botun yerine (fişleri ve kartlarıyla) ya da nakit oyunda boş koltuğa (sonraki elde girer).
      const ok = (x: PokerSeat) => (lobby ? x.type === 'open' || x.type === 'bot'
        : (x.type === 'bot' && !x.out) || (x.type === 'open' && s.mode === 'cash' && s.phase !== 'finished'));
      let i = -1;
      if (action.seat !== undefined) {
        const want = action.seat;
        if (!(want >= 0 && want < s.seats.length) || !ok(s.seats[want])) fail(lobby ? 'Bu koltuk dolu.' : 'Bu koltuğa oturamazsın.');
        i = want;
      } else {
        i = s.seats.findIndex((x) => x.type === 'bot' && !x.out && !lobby);
        if (i < 0) i = s.seats.findIndex(ok);
      }
      if (i < 0) fail('Boş koltuk ya da bot yok.');
      const prev = s.seats[i];
      if (lobby || prev.type === 'open') {
        const stack = lobby ? 0 : s.buyIn;
        s.seats[i] = { type: 'human', userId, name: action.name, idle: 0, stack, invested: stack };
        if (!lobby) s.lastText = `${action.name} masaya oturdu, sonraki elde oyunda.`;
      } else {
        s.seats[i] = { type: 'human', userId, name: action.name, idle: 0, stack: prev.stack, invested: s.mode === 'cash' ? prev.stack : prev.invested, out: prev.out };
        s.lastText = `${action.name}, ${bare(prev.name)} yerine oturdu.`;
        if (s.phase === 'betting' && s.turn === i) arm(s, now, rng);
      }
      break;
    }
    case 'leave': {
      if (me < 0) return state;
      const x = s.seats[me];
      if (s.phase === 'lobby') s.seats[me] = emptySeat();
      else if (x.out || (s.mode === 'cash' && !s.inHand[me])) s.seats[me] = { ...emptySeat(), out: x.out };
      else {
        s.seats[me] = botSeat(freeBotName(s, rng), x.stack, x.invested, rng);
        if (s.phase === 'betting' && s.turn === me) arm(s, now, rng);
      }
      passHost(s, userId);
      break;
    }
    case 'begin': {
      if (s.phase !== 'lobby') fail('Oyun zaten başladı.');
      if (s.hostId !== userId) fail('Oyunu sadece masayı kuran başlatabilir.');
      const humans = s.seats.filter((x) => x.type === 'human');
      const size = Math.max(2, Math.min(MAX_SEATS, Math.max(humans.length, Math.floor(action.size) || MAX_SEATS)));
      const seats: PokerSeat[] = [...humans];
      while (seats.length < size) {
        if (action.fillBots) {
          const tmp = { ...s, seats } as PokerState;
          seats.push(botSeat(freeBotName(tmp, rng), 0, 0, rng));
        } else seats.push(emptySeat());
      }
      if (seats.filter((x) => x.type !== 'open').length < 2) fail('En az iki oyuncu gerekli. Boşlara bot koyabilirsin.');
      s.seats = seats;
      s.mode = (action.mode === 'tournament' ? 'tournament' : 'cash') as PokerMode;
      resetForGame(s, rng);
      startHand(s, now, rng);
      break;
    }
    case 'rematch': {
      if (s.phase !== 'finished') fail('Oyun bitmedi.');
      if (me < 0) fail('Bu masada yerin yok.');
      // Turnuvada ayrılanların yerine bot gelir.
      s.seats = s.seats.map((x) => (x.type === 'open' ? botSeat(freeBotName(s, rng), 0, 0, rng) : x));
      resetForGame(s, rng);
      startHand(s, now, rng);
      break;
    }
    case 'resume': {
      if (me < 0) fail('Bu masada yerin yok.');
      if (!s.seats[me].auto && !s.seats[me].idle) return state;
      s.seats[me].auto = false; s.seats[me].idle = 0;
      if (s.phase === 'betting' && s.turn === me) arm(s, now, rng);
      break;
    }
    case 'move': {
      if (s.phase !== 'betting') fail('Şu an bahis turu yok.');
      if (me !== s.turn) fail('Sıra sende değil.');
      s.seats[me].idle = 0; s.seats[me].auto = false;
      doMove(s, me, action.kind, action.to, now, rng);
      break;
    }
    case 'show': {
      if (s.phase !== 'handEnd' || !s.result?.uncontested) fail('Şu an kart gösterilemez.');
      if (me < 0 || !s.result!.pots[0].winners.includes(me)) fail('Kartlarını yalnızca potu alan gösterebilir.');
      if (s.shown[me]) return state;
      s.shown[me] = true;
      s.flash = { text: bluffText(s, me), seat: me, at: now };
      break;
    }
  }
  return bumpVersion(s, now);
}

/** Rakipsiz kazananın kartları gösterilince: zayıf else blöf. */
export function bluffText(s: PokerState, seat: number) {
  const cards = [...s.holes[seat], ...s.board];
  if (cards.length >= 5) {
    const { score } = bestHand(cards);
    const cat = Math.floor(score / 13 ** 5);
    return cat === 0 ? 'Blöftü!' : `${handName(score)} vardı`;
  }
  const [a, b] = s.holes[seat];
  const pair = a % 13 === b % 13;
  const high = Math.max(a % 13, b % 13);
  return pair || high >= 11 ? 'Gerçek eldi' : 'Blöftü!';
}

/** Bot potu rakipsiz aldıysa ara sıra blöfünü gösterir. */
export function maybeBotShow(s: PokerState, now: number, rng: Rng) {
  if (s.phase !== 'handEnd' || !s.result?.uncontested) return;
  const w = s.result.pots[0].winners[0];
  if (s.seats[w]?.type !== 'bot' || s.shown[w]) return;
  const text = bluffText(s, w);
  const chance = text === 'Blöftü!' ? 0.45 : 0.12;
  if (rng() < chance) { s.shown[w] = true; s.flash = { text, seat: w, at: now }; }
}

/* ───────── görünümler ───────── */

export function redact(s: PokerState): PokerState {
  return { ...s, deck: [], holes: s.holes.map((h, i) => (s.shown[i] ? [...h] : h.map(() => -1))) };
}
export function publicView(s: PokerState, userId: string): PokerState {
  const me = seatOf(s, userId);
  const r = redact(s);
  if (me >= 0) r.holes[me] = [...s.holes[me]];
  return r;
}
