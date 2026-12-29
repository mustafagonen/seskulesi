import type { BJAction, BJCard, BJCtx, BJHand, BJSeat, BJState, HandResult } from './types';

export const SEATS = 7;
export const MIN_BET = 10;
export const MAX_BET = 50_000;
export const START_CHIPS = 10000;
export const REFILL_CHIPS = 10_000;
export const DECKS = 6;
/** Bu kadar kart çekildiyse (≈%75) bir sonraki elde deste yeniden karılır. */
export const CUT_AT = 234;
export const BET_MS = 18_000;
export const INSURANCE_MS = 10_000;
export const ACT_MS = 20_000;
export const PAYOUT_MS = 7_000;
export const CARD_MS = 260;
export const MAX_HANDS = 4;
export const CHIPS = [10, 50, 100, 500, 1000, 5000, 10_000, 25_000, 50_000] as const;

export const rankOf = (c: number) => c % 13;
export const suitOf = (c: number) => Math.floor(c / 13);
const pointOf = (c: number) => {
  const r = rankOf(c);
  return r === 0 ? 11 : Math.min(10, r + 1);
};
const isTen = (c: number) => rankOf(c) >= 9;

export function handValue(cards: { c: number }[]): { total: number; soft: boolean } {
  let total = 0;
  let aces = 0;
  for (const k of cards) {
    total += pointOf(k.c);
    if (rankOf(k.c) === 0) aces++;
  }
  while (total > 21 && aces > 0) { total -= 10; aces--; }
  // Hâlâ 11 sayılan bir as varsa el "yumuşak"tır.
  let soft = false;
  if (aces > 0) soft = true;
  return { total, soft };
}

export const isNatural = (h: BJHand) => !h.split && h.cards.length === 2 && handValue(h.cards).total === 21;

export function canDouble(seat: BJSeat, hand: BJHand) {
  return hand.cards.length === 2 && seat.chips >= hand.bet;
}
export function canSplit(seat: BJSeat, hand: BJHand) {
  if (hand.cards.length !== 2 || seat.hands.length >= MAX_HANDS || seat.chips < hand.bet) return false;
  const [a, b] = hand.cards;
  if (rankOf(a.c) === 0 && hand.split) return false;
  return isTen(a.c) ? isTen(b.c) : rankOf(a.c) === rankOf(b.c);
}

function clone<T>(x: T): T { return JSON.parse(JSON.stringify(x)) as T; }

export function emptyTable(): BJState {
  return {
    gameId: 'blackjack', version: 0, updatedAt: 0, phase: 'betting', hostId: '',
    seats: Array.from({ length: SEATS }, () => null),
    dealer: { cards: [], hole: false, holePos: -1 },
    seed: '', pos: 0, round: 0, shuffled: false, deadline: 0, turn: null,
    startAt: 0, dealerAt: 0, settleAt: 0, nextAt: 0, out: [], broke: [],
  };
}

export function normalizeState(s: BJState): BJState {
  const base = emptyTable();
  const seats = Array.from({ length: SEATS }, (_, i) => s.seats?.[i] ?? null);
  // Kurucu yazılmadan önce açılmış masada yetki ilk koltuktakinindir.
  const hostId = s.hostId || (seats.find(Boolean)?.userId ?? '');
  return { ...base, ...s, hostId, seats, dealer: { ...base.dealer, ...(s.dealer ?? {}) }, out: s.out ?? [], broke: s.broke ?? [] };
}

export function seatOf(s: BJState, userId: string) {
  return s.seats.findIndex((x) => x?.userId === userId);
}
export const inRound = (seat: BJSeat | null): seat is BJSeat => !!seat && seat.hands.length > 0;
const stake = (seat: BJSeat) => seat.hands.reduce((a, h) => a + h.bet, 0);

/** El bitti ve elde en küçük bahse yetecek fiş kalmadı. */
export const isBroke = (s: BJState, seat: BJSeat | null) => s.phase === 'payout' && inRound(seat) && seat.chips < MIN_BET;

/** Masa kapanırsa oyuncuya dönecek fiş: ödemesi yapılmamış elin bahsi iade edilir. */
export function cashOut(s: BJState, seat: BJSeat) {
  const open = s.phase === 'insurance' || s.phase === 'playing' || s.phase === 'dealer';
  return seat.chips + seat.bet + (open ? stake(seat) + (seat.insurance ?? 0) : 0);
}

const SHOE_SIZE = 52 * DECKS;
/**
 * Destedeki n. kart. Kalabalık bir elde (çok bölme) 6 deste bitebilir: o zaman
 * aynı tohumdan türeyen yeni bir desteyle devam edilir, el asla kartsız kalmaz.
 */
function cardAt(s: BJState, ctx: BJCtx, pos: number): number {
  const part = Math.floor(pos / SHOE_SIZE);
  return ctx.deck(part ? `${s.seed}+${part}` : s.seed)[pos % SHOE_SIZE];
}

function draw(s: BJState, ctx: BJCtx, o = 0): BJCard {
  return { c: cardAt(s, ctx, s.pos++), o };
}

function bump(s: BJState, now: number) { s.version++; s.updatedAt = now; return s; }

/** Kuran kalkıyorsa yetki masada kalan bir oyuncuya geçer. */
function passHost(s: BJState, userId: string) {
  if (s.hostId !== userId) return;
  s.hostId = s.seats.find((x) => x && x.userId !== userId && !x.leaving)?.userId ?? s.hostId;
}

function leaveOut(s: BJState, i: number) {
  const seat = s.seats[i];
  if (!seat) return;
  passHost(s, seat.userId);
  s.out.push({ userId: seat.userId, chips: seat.chips + seat.bet });
  s.seats[i] = null;
}

/* ───────── tur başlatma ───────── */
function startRound(s: BJState, now: number, ctx: BJCtx) {
  const players = s.seats.flatMap((x, i) => (x && x.bet > 0 ? [i] : []));
  if (!players.length) { s.deadline = 0; return; }
  s.seats.forEach((x) => { if (x && x.bet === 0) x.idle++; });
  if (!s.seed || s.pos > CUT_AT) { s.seed = ctx.newSeed(); s.pos = 0; s.shuffled = true; } else s.shuffled = false;
  s.round++;
  s.deadline = 0;
  s.dealer = { cards: [], hole: true, holePos: -1 };
  for (const i of players) {
    const seat = s.seats[i]!;
    seat.hands = [{ cards: [], bet: seat.bet, doubled: false, done: false, split: false }];
    seat.lastBet = seat.bet;
    seat.bet = 0; seat.ready = false; seat.insurance = 0; seat.delta = 0; seat.idle = 0;
  }
  let n = 0;
  for (const i of players) s.seats[i]!.hands[0].cards.push(draw(s, ctx, n++ * CARD_MS));
  s.dealer.cards.push(draw(s, ctx, n++ * CARD_MS));
  for (const i of players) s.seats[i]!.hands[0].cards.push(draw(s, ctx, n++ * CARD_MS));
  s.dealer.holePos = s.pos++; n++;
  s.startAt = now + n * CARD_MS + 600;
  for (const i of players) { const h = s.seats[i]!.hands[0]; if (isNatural(h)) h.done = true; }
  const up = s.dealer.cards[0].c;
  if (rankOf(up) === 0) {
    let any = false;
    for (const i of players) {
      const seat = s.seats[i]!;
      const cost = Math.floor(seat.hands[0].bet / 2);
      if (cost > 0 && seat.chips >= cost) { seat.insurance = null; any = true; }
    }
    if (any) { s.phase = 'insurance'; s.deadline = s.startAt + INSURANCE_MS; s.turn = null; return; }
    peek(s, now, ctx); return;
  }
  if (isTen(up)) { peek(s, now, ctx); return; }
  beginPlay(s, now, ctx);
}

function peek(s: BJState, now: number, ctx: BJCtx) {
  const hole = cardAt(s, ctx, s.dealer.holePos);
  if (handValue([s.dealer.cards[0], { c: hole }]).total === 21) {
    s.dealer.cards.push({ c: hole, o: 500, f: 1 });
    s.dealer.hole = false;
    s.phase = 'dealer'; s.turn = null; s.deadline = 0;
    s.dealerAt = Math.max(now, s.startAt);
    s.settleAt = s.dealerAt + 1500;
    return;
  }
  beginPlay(s, now, ctx);
}

function beginPlay(s: BJState, now: number, ctx: BJCtx) {
  s.phase = 'playing'; s.deadline = 0;
  s.turn = { seat: -1, hand: 0 };
  if (!nextTurn(s, now, ctx)) startDealer(s, now, ctx);
}

/** Sıradaki oynanacak ele geç. Bulamazsa false. */
function nextTurn(s: BJState, now: number, ctx: BJCtx): boolean {
  let { seat, hand } = s.turn ?? { seat: -1, hand: 0 };
  hand++;
  for (;;) {
    const cur = s.seats[seat];
    if (seat < 0 || !cur || hand >= cur.hands.length) {
      seat++; hand = 0;
      if (seat >= SEATS) { s.turn = null; return false; }
      continue;
    }
    const h = cur.hands[hand];
    if (h.done) { hand++; continue; }
    if (h.cards.length === 1) {
      h.cards.push(draw(s, ctx, 0));
      const v = handValue(h.cards).total;
      if (h.cards[0] && rankOf(h.cards[0].c) === 0 && h.split) h.done = true; // bölünmüş as: tek kart
      else if (v >= 21) h.done = true;
      if (h.done) { hand++; continue; }
    }
    s.turn = { seat, hand };
    s.deadline = Math.max(now, s.startAt) + ACT_MS;
    return true;
  }
}

function startDealer(s: BJState, now: number, ctx: BJCtx) {
  s.phase = 'dealer'; s.turn = null; s.deadline = 0;
  const base = Math.max(now, s.startAt);
  s.dealerAt = base;
  s.dealer.cards.push({ c: cardAt(s, ctx, s.dealer.holePos), o: 500, f: 1 });
  s.dealer.hole = false;
  const needs = s.seats.some((x) => x?.hands.some((h) => handValue(h.cards).total <= 21 && !isNatural(h)));
  let t = 500;
  if (needs) {
    while (handValue(s.dealer.cards).total < 17) { t += 900; s.dealer.cards.push(draw(s, ctx, t)); }
  }
  s.settleAt = base + t + 1100;
}

function payout(s: BJState, now: number) {
  const dv = handValue(s.dealer.cards).total;
  const dealerBJ = s.dealer.cards.length === 2 && dv === 21;
  for (const seat of s.seats) {
    if (!seat || !seat.hands.length) continue;
    const staked = stake(seat) + (seat.insurance ?? 0);
    let back = 0;
    for (const h of seat.hands) {
      const pv = handValue(h.cards).total;
      let res: HandResult;
      if (pv > 21) res = 'bust';
      else if (isNatural(h)) res = dealerBJ ? 'push' : 'blackjack';
      else if (dealerBJ) res = 'lose';
      else if (dv > 21 || pv > dv) res = 'win';
      else if (pv === dv) res = 'push';
      else res = 'lose';
      h.result = res;
      h.payout = res === 'blackjack' ? h.bet + Math.floor(h.bet * 1.5) : res === 'win' ? h.bet * 2 : res === 'push' ? h.bet : 0;
      back += h.payout;
    }
    if (dealerBJ && seat.insurance) back += seat.insurance * 3;
    seat.chips += back;
    seat.delta = back - staked;
    if (seat.chips < MIN_BET) s.broke.push({ userId: seat.userId, name: seat.name });
  }
  s.phase = 'payout'; s.turn = null; s.nextAt = now + PAYOUT_MS;
}

function newRound(s: BJState) {
  s.seats.forEach((seat, i) => {
    if (!seat) return;
    if (seat.leaving || seat.idle >= 3) { leaveOut(s, i); return; }
    seat.hands = []; seat.bet = 0; seat.ready = false; seat.insurance = 0;
  });
  s.phase = 'betting'; s.deadline = 0; s.turn = null;
  s.dealer = { cards: [], hole: false, holePos: -1 };
}

function resolveInsurance(s: BJState, now: number, ctx: BJCtx) {
  s.seats.forEach((x) => { if (x && x.insurance === null) x.insurance = 0; });
  peek(s, now, ctx);
}

/* ───────── zaman ilerletme ───────── */
export function tick(state: BJState, now: number, ctx: BJCtx): BJState {
  const s0 = state;
  switch (s0.phase) {
    case 'betting':
      if (!(s0.deadline && now >= s0.deadline)) return state;
      break;
    case 'insurance':
      if (now < s0.deadline) return state;
      break;
    case 'playing':
      if (now < s0.deadline) return state;
      break;
    case 'dealer':
      if (now < s0.settleAt) return state;
      break;
    case 'payout':
      if (now < s0.nextAt) return state;
      break;
  }
  const s = clone(s0);
  switch (s.phase) {
    case 'betting': startRound(s, now, ctx); break;
    case 'insurance': resolveInsurance(s, now, ctx); break;
    case 'playing': {
      const t = s.turn;
      const seat = t ? s.seats[t.seat] : null;
      if (t && seat) {
        seat.hands[t.hand].done = true;
        seat.idle++;
        if (!nextTurn(s, now, ctx)) startDealer(s, now, ctx);
      } else startDealer(s, now, ctx);
      break;
    }
    case 'dealer': payout(s, now); break;
    case 'payout': newRound(s); break;
  }
  return bump(s, now);
}

function settleDue(state: BJState, now: number, ctx: BJCtx) {
  let s = state;
  for (let i = 0; i < 10; i++) {
    const n = tick(s, now, ctx);
    if (n === s) break;
    s = n;
  }
  return s;
}

/* ───────── hamleler ───────── */
const fail = (msg: string): never => { throw new Error(msg); };

/** Bahis verip onaylayanlar hazırsa; pasif (önceki eli atlayan) ya da fişi bitmiş oyuncular beklemeyi tutmaz. */
function allReady(s: BJState) {
  return s.seats.every((x) => !x || (x.bet > 0 && x.ready) || x.idle > 0 || x.chips + x.bet < MIN_BET);
}

function advance(s: BJState, now: number, ctx: BJCtx) {
  if (!nextTurn(s, now, ctx)) startDealer(s, now, ctx);
}

export function applyAction(state: BJState, action: BJAction, userId: string, now: number, ctx: BJCtx): BJState {
  if (action.type === 'hurry') return settleDue(state, now, ctx);
  const base = settleDue(state, now, ctx);
  const s = clone(base);
  s.out = base === state ? [] : base.out;
  s.broke = base === state ? [] : base.broke;
  const i = seatOf(s, userId);
  const seat = i >= 0 ? s.seats[i]! : null;

  switch (action.type) {
    case 'sit': {
      if (seat) fail('Zaten masadasın.');
      const at = Math.floor(action.seat);
      if (!(at >= 0 && at < SEATS)) fail('Geçersiz koltuk.');
      if (s.seats[at]) fail('Bu koltuk dolu.');
      if (!s.seats.some((x) => x && !x.leaving)) s.hostId = userId;
      s.seats[at] = {
        userId, name: action.name.slice(0, 20), chips: Math.max(0, Math.floor(action.chips)), bet: 0, ready: false,
        lastBet: 0, hands: [], insurance: 0, delta: 0, idle: 0,
      };
      break;
    }
    case 'leave': {
      if (!seat) return base;
      if (!inRound(seat) || s.phase === 'payout' || s.phase === 'betting') {
        leaveOut(s, i);
        if (s.phase === 'betting' && !s.seats.some((x) => x && x.bet > 0)) s.deadline = 0;
      } else {
        seat.leaving = true;
        passHost(s, userId);
        if (s.phase === 'insurance' && seat.insurance === null) seat.insurance = 0;
        seat.hands.forEach((h) => { h.done = true; });
        if (s.phase === 'insurance') { if (s.seats.every((x) => !x || x.insurance !== null)) resolveInsurance(s, now, ctx); }
        else if (s.phase === 'playing' && s.turn?.seat === i) advance(s, now, ctx);
      }
      break;
    }
    case 'bet': {
      if (!seat) return fail('Masada değilsin.');
      if (s.phase !== 'betting') fail('Şu an bahis alınmıyor.');
      const amount = Math.floor(action.amount);
      if (!(amount === 0 || (amount >= MIN_BET && amount <= MAX_BET))) fail(`Bahis ${MIN_BET} ile ${MAX_BET.toLocaleString('tr-TR')} arasında olmalı.`);
      if (amount - seat.bet > seat.chips) fail('Yeterli fişin yok.');
      seat.chips -= amount - seat.bet;
      seat.bet = amount; seat.ready = false; seat.idle = 0; seat.delta = 0;
      if (amount > 0 && !s.deadline) s.deadline = now + BET_MS;
      if (!s.seats.some((x) => x && x.bet > 0)) s.deadline = 0;
      break;
    }
    case 'ready': {
      if (!seat || s.phase !== 'betting' || seat.bet <= 0) fail('Önce bahis koymalısın.');
      seat!.ready = true;
      if (allReady(s)) startRound(s, now, ctx);
      break;
    }
    case 'rebuy': {
      if (!seat || s.phase !== 'betting' || seat.bet > 0 || seat.chips >= MIN_BET) fail('Fiş alamazsın.');
      seat!.chips = Math.max(0, Math.floor(action.chips));
      break;
    }
    case 'insurance': {
      if (!seat || s.phase !== 'insurance' || seat.insurance !== null) fail('Sigorta sırası değil.');
      if (action.take) {
        const cost = Math.floor(seat!.hands[0].bet / 2);
        if (seat!.chips < cost) fail('Sigorta için fişin yok.');
        seat!.chips -= cost; seat!.insurance = cost;
      } else seat!.insurance = 0;
      seat!.idle = 0;
      if (s.seats.every((x) => !x || x.insurance !== null)) resolveInsurance(s, now, ctx);
      break;
    }
    case 'hit': case 'stand': case 'double': case 'split': {
      if (s.phase !== 'playing' || !s.turn || s.turn.seat !== i) fail('Sıra sende değil.');
      if (now < s.startAt - 150) fail('Kartlar dağıtılıyor.');
      const hand = seat!.hands[s.turn!.hand];
      seat!.idle = 0;
      if (action.type === 'stand') { hand.done = true; advance(s, now, ctx); break; }
      if (action.type === 'hit') {
        hand.cards.push(draw(s, ctx, 0));
        if (handValue(hand.cards).total >= 21) { hand.done = true; advance(s, now, ctx); }
        else s.deadline = now + ACT_MS;
        break;
      }
      if (action.type === 'double') {
        if (hand.cards.length !== 2) fail('Sadece ilk iki kartla katlayabilirsin.');
        if (seat!.chips < hand.bet) fail('Katlamak için yeterli fişin yok.');
        seat!.chips -= hand.bet; hand.bet *= 2; hand.doubled = true;
        hand.cards.push(draw(s, ctx, 0));
        hand.done = true; advance(s, now, ctx);
        break;
      }
      // split
      const [a, b] = hand.cards;
      if (hand.cards.length !== 2 || (isTen(a.c) ? !isTen(b.c) : rankOf(a.c) !== rankOf(b.c))) fail('Bu eli bölemezsin.');
      if (seat!.hands.length >= MAX_HANDS) fail('En fazla 4 ele bölebilirsin.');
      if (rankOf(a.c) === 0 && hand.split) fail('As tekrar bölünemez.');
      if (seat!.chips < hand.bet) fail('Bölmek için yeterli fişin yok.');
      seat!.chips -= hand.bet;
      const second: BJHand = { cards: [b], bet: hand.bet, doubled: false, done: false, split: true };
      hand.cards = [a]; hand.split = true;
      seat!.hands.splice(s.turn!.hand + 1, 0, second);
      // Bu ele ikinci kartı hemen ver; yeni el sırası gelince kart alacak.
      s.turn = { seat: i, hand: s.turn!.hand - 1 };
      advance(s, now, ctx);
      break;
    }
  }
  return bump(s, now);
}

/**
 * Kuran masayı dağıtır: el bitirilir, herkes fişiyle kalkar (`out`).
 * Kuranın eli ve oynanmış eller eldeki kartlarla sonuçlanır; yoksa kötü ele düşen kuran masayı
 * dağıtıp kaybından kaçardı. Elini henüz bitirmemiş diğer oyuncuların bahsi iade edilir.
 */
export function dissolve(state: BJState, now: number, ctx: BJCtx): BJState {
  const base = settleDue(state, now, ctx);
  const s = clone(base);
  if (base === state) { s.out = []; s.broke = []; }
  if (s.phase === 'insurance' || s.phase === 'playing') {
    for (const seat of s.seats) {
      if (!inRound(seat)) continue;
      if (seat.userId !== s.hostId && seat.hands.some((h) => !h.done)) {
        seat.chips = cashOut(s, seat);
        seat.hands = []; seat.insurance = 0;
      } else {
        seat.hands.forEach((h) => { h.done = true; });
        seat.insurance ??= 0;
      }
    }
    startDealer(s, now, ctx);
  }
  if (s.phase === 'dealer') payout(s, now);
  s.seats.forEach((_, i) => leaveOut(s, i));
  return bump(s, now);
}

/** Süpürücü için: boşalmış ya da terk edilmiş masayı kapat. */
export function settle(state: BJState, now: number, updatedAt: number, ctx: BJCtx): BJState | 'keep' | 'drop' {
  if (state.seats.every((x) => !x)) return now - updatedAt > 30_000 ? 'drop' : 'keep';
  if (now - updatedAt > 10 * 60_000) return 'drop';
  const next = settleDue(state, now, ctx);
  return next === state ? 'keep' : next;
}
