import { botBid, botPlay, botTrump } from './bot';
import type { BatakAction, BatakMode, BatakState, Contract, HandLog, Suit } from './types';

export const SEATS = 4;
export const MIN_BID = 5;
export const DEALER_MIN_BID = 4;
/** Eşli oyunda ihale en az 8'den açılır; herkes pas geçip ihale dağıtana kalsa da. */
export const TEAM_MIN_BID = 8;
export const BID_MS = 25_000;
export const TURN_MS = 30_000;
/** Süresini iki kez kaçıran oyuncunun yerine oynanana kadar beklenen süre. */
export const AUTO_MS = 6_000;
export const TRICK_MS = 1_700;
export const HANDEND_MS = 11_000;
export const BOT_NAMES = ['Cemil', 'Nevin', 'Kadir', 'Seda', 'Orhan', 'Gülay'];
export const SUIT_SYMBOL = ['♠', '♥', '♦', '♣'];
export const SUIT_NAME = ['Maça', 'Kupa', 'Karo', 'Sinek'];
export const RANK_LABEL = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

export type Rng = () => number;

export const suitOf = (c: number) => Math.floor(c / 13) as Suit;
export const rankOf = (c: number) => c % 13;
export const partnerOf = (seat: number) => (seat + 2) % 4;
export const teamOf = (seat: number) => seat % 2;
/**
 * Yer eli: eşli oyunda koz seçilince ihaleyi alanın ortağı kartlarını masaya açar. Açık el yoksa -1.
 */
export const dummyOf = (s: BatakState) => (s.mode === 'team' && s.contract && s.contract.trump !== null ? partnerOf(s.contract.seat) : -1);
/**
 * Bu koltuğun kartını kim atar. Yer elini ihaleyi alan oynar; ihaleyi bot aldıysa ortağı olan
 * oyuncu oyunun dışında kalmasın diye kendi (açık) elini kendisi oynar.
 */
export function controllerOf(s: BatakState, seat: number): number {
  if (seat < 0 || seat !== dummyOf(s)) return seat;
  const c = (s.contract as Contract).seat;
  return s.seats[c].type === 'human' ? c : seat;
}
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

export function waitingTable(hostId: string, name: string): BatakState {
  return {
    gameId: 'batak', version: 0, updatedAt: 0, mode: 'single', phase: 'lobby', hostId,
    seats: [
      { type: 'human', userId: hostId, name, idle: 0 },
      { type: 'open', userId: '', name: '', idle: 0 },
      { type: 'open', userId: '', name: '', idle: 0 },
      { type: 'open', userId: '', name: '', idle: 0 },
    ],
    hands: [[], [], [], []], dealId: 0, dealer: 0, round: 0, totalRounds: 5,
    bids: [null, null, null, null], bidTurn: 0, high: null, contract: null,
    trick: [], leader: 0, turn: -1, trickNo: 0, tricksWon: [0, 0, 0, 0], broken: false, lastTrick: null, history: [],
    played: [], score: [0, 0, 0, 0], log: [], deadline: 0, botAt: 0, nextAt: 0, winners: [], lastText: '',
  };
}

export function normalizeState(s: BatakState): BatakState {
  const base = waitingTable(s.hostId ?? '', '');
  return { ...base, ...s };
}

export const seatOf = (s: BatakState, userId: string) => s.seats.findIndex((x) => x.type === 'human' && x.userId === userId);
export const humanCount = (s: BatakState) => s.seats.filter((x) => x.type === 'human').length;
export const handOpen = (h?: number[]) => !!h && h.length > 0 && h.some((c) => c >= 0);

/* ───────── kural yardımcıları ───────── */

/** Şu ana kadarki elde kazanan kart (koz varsa en yüksek koz, yoksa açılan renkteki en yüksek). */
export function trickWinner(trick: { seat: number; card: number }[], trump: Suit): number {
  const lead = suitOf(trick[0].card);
  let best = trick[0];
  for (const t of trick.slice(1)) {
    const a = suitOf(t.card), b = suitOf(best.card);
    if (a === b ? rankOf(t.card) > rankOf(best.card) : a === trump) best = t;
  }
  void lead;
  return best.seat;
}

/** Elinden oynayabileceği kartlar. */
export function legalCards(s: BatakState, seat: number, hand = s.hands[seat]): number[] {
  const trump = s.contract?.trump;
  if (trump === null || trump === undefined) return [];
  const bySuit = (su: number) => hand.filter((c) => suitOf(c) === su);
  const trumps = bySuit(trump);
  if (s.trick.length === 0) {
    const side = hand.filter((c) => suitOf(c) !== trump);
    // Eşli oyunda kozla ilk elden bile çıkılabilir; tekli oyunda önce kozun düşmesi gerekir.
    if (s.mode === 'team' || side.length === 0) return [...hand];
    if (s.trickNo === 0 || !s.broken) return side;
    return [...hand];
  }
  const lead = suitOf(s.trick[0].card);
  const trumpsInTrick = s.trick.filter((t) => suitOf(t.card) === trump);
  const own = bySuit(lead);
  if (own.length) {
    if (lead === trump) {
      const top = Math.max(...s.trick.map((t) => rankOf(t.card)));
      const higher = own.filter((c) => rankOf(c) > top);
      return higher.length ? higher : own;
    }
    if (trumpsInTrick.length) return own;
    const top = Math.max(...s.trick.filter((t) => suitOf(t.card) === lead).map((t) => rankOf(t.card)));
    const higher = own.filter((c) => rankOf(c) > top);
    return higher.length ? higher : own;
  }
  if (trumps.length) {
    if (trumpsInTrick.length) {
      const top = Math.max(...trumpsInTrick.map((t) => rankOf(t.card)));
      const higher = trumps.filter((c) => rankOf(c) > top);
      return higher.length ? higher : trumps;
    }
    return trumps;
  }
  return [...hand];
}

export function minBidFor(s: BatakState): number {
  if (s.high) return Math.min(13, s.high.bid + 1);
  if (s.mode === 'team') return TEAM_MIN_BID;
  return s.bidTurn === s.dealer ? DEALER_MIN_BID : MIN_BID;
}
export const canPass = (s: BatakState) => !(s.bidTurn === s.dealer && !s.high);

function sortHand(h: number[]) {
  // Renkler dönüşümlü kırmızı/siyah, kartlar büyükten küçüğe.
  const order = [0, 1, 3, 2];
  return [...h].sort((a, b) => order.indexOf(suitOf(a)) - order.indexOf(suitOf(b)) || rankOf(b) - rankOf(a));
}

/* ───────── zamanlayıcı ───────── */

function actor(s: BatakState): number {
  if (s.phase === 'bidding') return s.bidTurn;
  if (s.phase === 'trump') return s.contract?.seat ?? -1;
  if (s.phase === 'playing') return s.turn;
  return -1;
}

/** Sıradaki hamleyi yapacak koltuk (yer eli sırasında ihaleyi alan). */
export const moverOf = (s: BatakState) => controllerOf(s, actor(s));

function arm(s: BatakState, now: number, rng: Rng) {
  const a = moverOf(s);
  s.deadline = 0; s.botAt = 0;
  if (a < 0) return;
  if (s.seats[a].type === 'bot') s.botAt = now + 750 + Math.floor(rng() * 900);
  else if (s.seats[a].auto) s.deadline = now + AUTO_MS;
  else s.deadline = now + (s.phase === 'playing' ? TURN_MS : BID_MS);
}

/* ───────── el akışı ───────── */

function shuffle(rng: Rng) {
  const d = Array.from({ length: 52 }, (_, i) => i);
  for (let i = 51; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
  return d;
}

function startHand(s: BatakState, now: number, rng: Rng) {
  const deck = shuffle(rng);
  s.hands = [0, 1, 2, 3].map((i) => sortHand(deck.slice(i * 13, i * 13 + 13)));
  s.dealId++; s.round++;
  s.dealer = s.round === 1 ? Math.floor(rng() * 4) : (s.dealer + 1) % 4;
  s.bids = [null, null, null, null]; s.high = null; s.contract = null;
  s.trick = []; s.tricksWon = [0, 0, 0, 0]; s.trickNo = 0; s.broken = false; s.lastTrick = null; s.played = []; s.history = [];
  s.phase = 'bidding'; s.bidTurn = (s.dealer + 1) % 4; s.turn = -1; s.nextAt = 0;
  s.lastText = `${s.round}. el dağıtıldı. İhale ${s.seats[s.bidTurn].name} oyuncusunda.`;
  arm(s, now, rng);
}

function finishBidding(s: BatakState, now: number, rng: Rng) {
  const h = s.high!;
  s.contract = { seat: h.seat, bid: h.bid, trump: null };
  s.phase = 'trump'; s.bidTurn = -1; s.turn = -1;
  s.lastText = `${s.seats[h.seat].name} ${h.bid} el ile ihaleyi aldı.`;
  arm(s, now, rng);
}

function doBid(s: BatakState, amount: number, now: number, rng: Rng) {
  const who = s.bidTurn;
  s.bids[who] = amount;
  if (amount > 0) s.high = { seat: who, bid: amount };
  s.lastText = amount > 0 ? `${s.seats[who].name}: ${amount}` : `${s.seats[who].name}: pas`;
  if (amount === 13) { finishBidding(s, now, rng); return; }
  // Pas geçmeyen tek kişi ihaleyi tutuyorsa ihale biter.
  const left = [0, 1, 2, 3].filter((i) => s.bids[i] !== 0);
  if (s.high && left.length === 1 && left[0] === s.high.seat) { finishBidding(s, now, rng); return; }
  let next = (who + 1) % 4;
  while (s.bids[next] === 0) next = (next + 1) % 4;
  s.bidTurn = next;
  arm(s, now, rng);
}

function doTrump(s: BatakState, suit: Suit, now: number, rng: Rng) {
  const c = s.contract as Contract;
  c.trump = suit;
  s.phase = 'playing'; s.leader = c.seat; s.turn = c.seat; s.trick = []; s.trickNo = 0;
  const open = dummyOf(s);
  s.lastText = `Koz ${SUIT_NAME[suit]} ${SUIT_SYMBOL[suit]}. ${open >= 0 ? `${s.seats[open].name} elini açtı. ` : ''}${s.seats[c.seat].name} başlıyor.`;
  arm(s, now, rng);
}

function doPlay(s: BatakState, seat: number, card: number, now: number, rng: Rng) {
  s.hands[seat] = s.hands[seat].filter((c) => c !== card);
  s.trick.push({ seat, card });
  s.played.push(card);
  if (s.trick.length === 4) {
    s.phase = 'trickEnd'; s.turn = -1; s.deadline = 0; s.botAt = 0; s.nextAt = now + TRICK_MS;
    return;
  }
  s.turn = (seat + 1) % 4;
  arm(s, now, rng);
}

export function scoreHand(s: BatakState): HandLog {
  const c = s.contract as Contract;
  const team = s.mode === 'team';
  const side = team ? [c.seat, partnerOf(c.seat)] : [c.seat];
  const got = side.reduce((a, i) => a + s.tricksWon[i], 0);
  const made = got >= c.bid;
  // Her el 10 puan. İhaleyi tutan aldığı el kadar yazar, batan ihalesi kadar düşer; diğerleri aldıkları el kadar yazar.
  const delta = [0, 0, 0, 0];
  for (const i of side) delta[i] = made ? 10 * got : -10 * c.bid;
  for (let i = 0; i < 4; i++) {
    if (side.includes(i)) continue;
    delta[i] = 10 * (team ? s.tricksWon[i] + s.tricksWon[partnerOf(i)] : s.tricksWon[i]);
  }
  return { round: s.round, bidder: c.seat, bid: c.bid, trump: c.trump as Suit, tricks: [...s.tricksWon], made, delta };
}

function resolveTrick(s: BatakState, now: number, rng: Rng) {
  const trump = (s.contract as Contract).trump as Suit;
  const winner = trickWinner(s.trick, trump);
  s.tricksWon[winner]++;
  if (s.trick.some((t) => suitOf(t.card) === trump)) s.broken = true;
  s.lastTrick = { cards: s.trick, winner };
  s.history = [...(s.history ?? []), { cards: s.trick, winner }];
  s.trick = []; s.trickNo++;
  if (s.trickNo === 13) {
    const log = scoreHand(s);
    s.log.push(log);
    log.delta.forEach((d, i) => { s.score[i] += d; });
    s.phase = 'handEnd'; s.turn = -1; s.nextAt = now + HANDEND_MS; s.deadline = 0; s.botAt = 0;
    s.lastText = log.made ? `${s.seats[log.bidder].name} ihaleyi tuttu (+${log.delta[log.bidder]}).` : `${s.seats[log.bidder].name} ihalede battı (${log.delta[log.bidder]}).`;
    return;
  }
  s.phase = 'playing'; s.leader = winner; s.turn = winner;
  s.lastText = `${s.seats[winner].name} eli aldı.`;
  arm(s, now, rng);
}

function endHand(s: BatakState, now: number, rng: Rng) {
  const top = Math.max(...s.score);
  const leaders = s.score.map((v, i) => (v === top ? i : -1)).filter((i) => i >= 0);
  const tiedTeams = s.mode === 'team' && leaders.every((i) => teamOf(i) === teamOf(leaders[0]));
  const tied = s.mode === 'team' ? !tiedTeams : leaders.length > 1;
  if (s.round >= s.totalRounds && !tied) {
    s.phase = 'finished'; s.winners = leaders; s.turn = -1; s.deadline = 0; s.botAt = 0;
    s.lastText = `Oyun bitti: ${leaders.map((i) => s.seats[i].name).join(' & ')} kazandı.`;
    return;
  }
  if (s.round >= s.totalRounds) s.totalRounds = s.round + 1;
  startHand(s, now, rng);
}

/* ───────── otomatik hamleler ───────── */

function autoMove(s: BatakState, seat: number, now: number, rng: Rng) {
  if (s.phase === 'bidding') {
    const amount = botBid(s, seat, rng);
    doBid(s, amount, now, rng);
  } else if (s.phase === 'trump') {
    doTrump(s, botTrump(s.hands[seat]), now, rng);
  } else if (s.phase === 'playing') {
    doPlay(s, seat, botPlay(s, seat, rng), now, rng);
  }
}

function bumpVersion(s: BatakState, now: number) { s.version++; s.updatedAt = now; return s; }

/** Zamanı gelen bot hamlesi, süre aşımı ve faz geçişleri. Bir adım ilerletir. */
export function tick(state: BatakState, now: number, rng: Rng = Math.random): BatakState {
  const due = (() => {
    switch (state.phase) {
      case 'bidding': case 'trump': case 'playing': {
        const a = moverOf(state);
        if (a < 0) return false;
        return state.seats[a].type === 'bot' ? !!state.botAt && now >= state.botAt : !!state.deadline && now >= state.deadline;
      }
      case 'trickEnd': case 'handEnd': return now >= state.nextAt;
      default: return false;
    }
  })();
  if (!due) return state;
  const s = clone(state);
  switch (s.phase) {
    case 'trickEnd': resolveTrick(s, now, rng); break;
    case 'handEnd': endHand(s, now, rng); break;
    default: {
      const a = actor(s);
      const seat = s.seats[moverOf(s)];
      if (seat.type === 'human') {
        seat.idle++;
        if (seat.idle >= 2) seat.auto = true;
      }
      autoMove(s, a, now, rng);
    }
  }
  return bumpVersion(s, now);
}

/** Terk edilmiş masaları kapatır, süresi gelen adımları ilerletir. */
export function settle(state: BatakState, now: number, updatedAt: number, rng: Rng = Math.random): BatakState | 'keep' | 'drop' {
  if (!humanCount(state)) return 'drop';
  if (state.phase === 'lobby') return now - updatedAt > 15 * 60_000 ? 'drop' : 'keep';
  if (state.phase === 'finished') return now - updatedAt > 60_000 ? 'drop' : 'keep';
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

const fail = (m: string): never => { throw new Error(m); };

export function applyAction(state: BatakState, action: BatakAction, userId: string, now: number, rng: Rng = Math.random): BatakState {
  if (action.type === 'hurry') {
    if (seatOf(state, userId) < 0) fail('Bu masada yerin yok.');
    return tick(state, now, rng);
  }
  const s = clone(state);
  const me = seatOf(s, userId);

  switch (action.type) {
    case 'join': {
      if (me >= 0) return state;
      if (s.phase !== 'lobby') fail('Oyun başladı; bir botun yerine geçebilirsin.');
      const i = s.seats.findIndex((x) => x.type === 'open');
      if (i < 0) fail('Masa dolu.');
      s.seats[i] = { type: 'human', userId, name: action.name, idle: 0 };
      break;
    }
    case 'sit': {
      if (me >= 0) fail('Zaten masadasın.');
      const want = action.seat;
      const ok = (x: { type: string }) => (s.phase === 'lobby' ? x.type === 'open' || x.type === 'bot' : x.type === 'bot');
      let i = -1;
      if (want !== undefined) {
        if (!(want >= 0 && want < 4) || !ok(s.seats[want])) fail(s.phase === 'lobby' ? 'Bu koltuk dolu.' : 'Yalnızca bot koltuğuna geçebilirsin.');
        i = want;
      } else i = s.seats.findIndex(ok);
      if (i < 0) fail('Boş koltuk ya da bot yok.');
      s.seats[i] = { type: 'human', userId, name: action.name, idle: 0 };
      if (s.phase !== 'lobby') {
        s.lastText = `${action.name}, botun yerine oturdu.`;
        if (moverOf(s) === i) arm(s, now, rng);
      }
      break;
    }
    case 'leave': {
      if (me < 0) return state;
      if (s.phase === 'lobby') {
        s.seats[me] = { type: 'open', userId: '', name: '', idle: 0 };
        if (s.hostId === userId) {
          const next = s.seats.find((x) => x.type === 'human');
          if (next) s.hostId = next.userId;
        }
      } else {
        s.seats[me] = { type: 'bot', userId: '', name: s.seats[me].name, idle: 0 };
        if (s.hostId === userId) {
          const next = s.seats.find((x) => x.type === 'human');
          if (next) s.hostId = next.userId;
        }
        // Kalkan ihaleciyse yer elinin sırası da ondaydı: saat yeniden kurulur.
        if (moverOf(state) === me) arm(s, now, rng);
      }
      break;
    }
    case 'begin': {
      if (s.phase !== 'lobby') fail('Oyun zaten başladı.');
      if (s.hostId !== userId) fail('Oyunu sadece masayı kuran başlatabilir.');
      if (action.fillBots) {
        let n = 0;
        s.seats = s.seats.map((x) => (x.type === 'open' ? { type: 'bot' as const, userId: '', name: BOT_NAMES[n++ % BOT_NAMES.length] + ' (Bot)', idle: 0 } : x));
      } else if (s.seats.some((x) => x.type === 'open')) fail('Masada boş koltuk var.');
      s.mode = (action.mode === 'team' ? 'team' : 'single') as BatakMode;
      s.totalRounds = [3, 5, 7, 9, 11].includes(action.rounds) ? action.rounds : 5;
      s.score = [0, 0, 0, 0]; s.log = []; s.round = 0; s.winners = [];
      startHand(s, now, rng);
      break;
    }
    case 'rematch': {
      if (s.phase !== 'finished') fail('Oyun bitmedi.');
      if (me < 0) fail('Bu masada yerin yok.');
      s.score = [0, 0, 0, 0]; s.log = []; s.round = 0; s.winners = []; s.totalRounds = [3, 5, 7, 9, 11].includes(s.totalRounds) ? s.totalRounds : 5;
      startHand(s, now, rng);
      break;
    }
    case 'resume': {
      if (me < 0) fail('Bu masada yerin yok.');
      if (!s.seats[me].auto && !s.seats[me].idle) return state;
      s.seats[me].auto = false; s.seats[me].idle = 0;
      if (moverOf(s) === me) arm(s, now, rng);
      break;
    }
    case 'bid': {
      if (s.phase !== 'bidding') fail('Şu an ihale yok.');
      if (me !== s.bidTurn) fail('İhale sırası sende değil.');
      const a = Math.floor(action.amount);
      if (a === 0) { if (!canPass(s)) fail('Herkes pas geçti; ihale sana kaldı.'); }
      else if (a < minBidFor(s) || a > 13) fail(`İhale en az ${minBidFor(s)} olmalı.`);
      s.seats[me].idle = 0; s.seats[me].auto = false;
      doBid(s, a, now, rng);
      break;
    }
    case 'trump': {
      if (s.phase !== 'trump') fail('Şu an koz seçilmiyor.');
      if (me !== s.contract?.seat) fail('Kozu ihaleyi alan seçer.');
      if (![0, 1, 2, 3].includes(action.suit)) fail('Geçersiz koz.');
      s.seats[me].idle = 0; s.seats[me].auto = false;
      doTrump(s, action.suit, now, rng);
      break;
    }
    case 'play': {
      if (s.phase !== 'playing') fail('Şu an kart atılmıyor.');
      const seat = s.turn;
      if (me < 0 || me !== controllerOf(s, seat)) {
        fail(me >= 0 && me === seat ? `Elin açık; kartlarını ${s.seats[controllerOf(s, seat)].name} oynuyor.` : 'Sıra sende değil.');
      }
      if (!s.hands[seat].includes(action.card)) fail(seat === me ? 'Bu kart elinde yok.' : 'Sıra ortağının açık elinde; onun kartlarından birini oyna.');
      if (!legalCards(s, seat).includes(action.card)) fail(playRuleHint(s, seat));
      s.seats[me].idle = 0; s.seats[me].auto = false;
      doPlay(s, seat, action.card, now, rng);
      break;
    }
  }
  return bumpVersion(s, now);
}

export function playRuleHint(s: BatakState, me: number) {
  const trump = s.contract?.trump as Suit;
  if (s.trick.length === 0) {
    return s.trickNo === 0 ? 'İlk eli koz dışı bir kartla açmalısın.' : 'Koz henüz oynanmadı; kozla başlayamazsın.';
  }
  const lead = suitOf(s.trick[0].card);
  if (s.hands[me].some((c) => suitOf(c) === lead)) return 'Açılan renkten, yerdeki kartı geçen bir kart atmalısın.';
  if (s.hands[me].some((c) => suitOf(c) === trump)) return 'Rengin yok; koz atmak zorundasın (varsa yerdeki kozu geç).';
  return 'Bu kartı atamazsın.';
}

/* ───────── görünümler ───────── */

/** Odadaki herkesin gördüğü hal: eller kapalı, yalnızca yer eli açık. */
export function redact(s: BatakState): BatakState {
  const open = dummyOf(s);
  return { ...s, hands: s.hands.map((h, i) => (i === open ? [...h] : h.map(() => -1))) };
}
export function publicView(s: BatakState, userId: string): BatakState {
  const me = seatOf(s, userId);
  const r = redact(s);
  if (me >= 0) r.hands[me] = [...s.hands[me]];
  return r;
}
