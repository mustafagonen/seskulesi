import {
  arrangeMeld,
  attachToMeld,
  canOpen,
  classifyMeld,
  findAutoMelds,
  groupsPoints,
  isValidMeld,
  isValidPair,
  isValidRun,
  isValidSet,
  leaveOne,
  meldPoints,
  solveHand,
  solvePairs,
  swapWildInMeld,
} from './melds';
import { buildDeck, isWild, okeyFace, shuffle, tileFace, tileValue, type Tile } from './tiles';
import type { HandResult, Kule101Action, Kule101State, Meld, SeatPlayer } from './types';

export const HANDS = 11;
export const HAND_CHOICES = [3, 5, 7, 9, 11] as const;
export const HUMAN_TURN_MS = 30_000;
/** Süresini kaçırdığı için yerine bot oynayan oyuncu: geri dönebilsin ama masa da beklemesin. */
export const AUTO_TURN_MS = 10_000;
/** Bot hamlesi: çekip atma animasyonu bitsin, oyun da akıcı kalsın. */
export const BOT_TURN_MS = 3_000;
/** Üst üste bu kadar süre kaçıran oyuncunun yerine bot oynar. */
export const MISSED_LIMIT = 2;

const NEXT = (seat: number) => (seat + 3) % 4;

export function isBotSeat(seat: SeatPlayer | undefined) {
  return !!seat && (seat.type === 'bot' || (seat.type === 'human' && !!seat.auto));
}

export function deadlineFor(seat?: SeatPlayer) {
  if (seat?.type === 'bot') return Date.now() + BOT_TURN_MS;
  return Date.now() + (seat?.auto ? AUTO_TURN_MS : HUMAN_TURN_MS);
}

export function emptyLobby(hostId: string, seats: SeatPlayer[]): Kule101State {
  return {
    phase: 'lobby',
    hostId,
    seats,
    dealer: 0,
    turn: 0,
    mustDiscard: false,
    drewFromDiscard: false,
    indicator: null,
    pile: [],
    discard: [],
    discardBy: [],
    hands: [[], [], [], []],
    opened: [false, false, false, false],
    openMode: [null, null, null, null],
    openPoints: [0, 0, 0, 0],
    table: [[], [], [], []],
    totals: [0, 0, 0, 0],
    limit: 0,
    handLimit: HANDS,
    dealId: 0,
    sheet: [],
    penalties: [0, 0, 0, 0],
    penaltyNotes: [[], [], [], []],
    freshOpen: [false, false, false, false],
    handNo: 0,
    turnDeadline: 0,
    lastDrawnId: null,
    lastText: 'Masa kuruldu. Başlatınca botlar boş koltuklara oturur.',
    version: 1,
    missed: [0, 0, 0, 0],
    result: null,
  };
}

export function waitingTable(hostId: string, name: string): Kule101State {
  const seats: SeatPlayer[] = [0, 1, 2, 3].map((seat) => (
    seat === 0
      ? { seat, type: 'human', userId: hostId, name }
      : { seat, type: 'open', userId: '', name: 'Boş' }
  ));
  return {
    ...emptyLobby(hostId, seats),
    lastText: 'Oyuncular bekleniyor. İstersen botla doldurup başlat.',
  };
}

const BOT_NAMES = ['Kule Bot', 'Nöbetçi', 'Mızrak', 'Kale'];

export function fillBots(seats: SeatPlayer[]): SeatPlayer[] {
  let i = 0;
  return [0, 1, 2, 3].map((index) => {
    const seat = seats.find((s) => s.seat === index) || seats[index];
    if (seat && seat.type === 'human' && seat.userId) return { ...seat, seat: index };
    return {
      seat: index,
      type: 'bot' as const,
      userId: `bot_${index}`,
      name: BOT_NAMES[i++ % BOT_NAMES.length],
    };
  });
}

/** 106 taş: gösterge ayrılır, başlayan 22, diğerleri 21 taş alır, kalan 20 taş yerde. */
export function dealHand(state: Kule101State, rand: () => number = Math.random): Kule101State {
  const deck = shuffle(buildDeck(), rand);
  // Gösterge sahte okey olamaz; sahte çıkarsa destenin altına gömülür.
  const buried: Tile[] = [];
  let indicator = deck.pop()!;
  while (indicator.fake && deck.length) {
    buried.push(indicator);
    indicator = deck.pop()!;
  }
  deck.unshift(...buried);
  const starter = state.dealer % 4;
  const hands: Tile[][] = [[], [], [], []];
  for (let s = 0; s < 4; s++) {
    hands[s] = deck.splice(0, s === starter ? 22 : 21);
  }
  const seats = state.seats.map((s) => ({ ...s, auto: false }));
  return {
    ...state,
    seats,
    phase: 'playing',
    turn: starter,
    mustDiscard: true,
    drewFromDiscard: false,
    indicator,
    pile: deck,
    discard: [],
    discardBy: [],
    hands,
    opened: [false, false, false, false],
    openMode: [null, null, null, null],
    openPoints: [0, 0, 0, 0],
    table: [[], [], [], []],
    lastDrawnId: null,
    missed: [0, 0, 0, 0],
    penalties: [0, 0, 0, 0],
    penaltyNotes: [[], [], [], []],
    freshOpen: [false, false, false, false],
    dealId: (state.dealId ?? 0) + 1,
    result: null,
    turnDeadline: deadlineFor(seats[starter]),
    lastText: `${seats[starter].name} eli başlatır.`,
    version: state.version + 1,
  };
}

export function totalTiles(state: Kule101State) {
  return state.hands.reduce((s, h) => s + h.length, 0)
    + state.pile.length
    + state.discard.length
    + (state.indicator ? 1 : 0)
    + state.table.reduce((s, row) => s + row.reduce((n, m) => n + m.tiles.length, 0), 0);
}

function take(hand: Tile[], id: string) {
  const i = hand.findIndex((t) => t.id === id);
  if (i < 0) return null;
  const tile = hand[i];
  const next = [...hand];
  next.splice(i, 1);
  return { tile, next };
}

function addFine(state: Kule101State, seat: number, reason: string) {
  const penalties = [...(state.penalties ?? [0, 0, 0, 0])];
  penalties[seat] += 101;
  const penaltyNotes = [0, 1, 2, 3].map((i) => [...(state.penaltyNotes?.[i] ?? [])]);
  penaltyNotes[seat].push(reason);
  return { penalties, penaltyNotes };
}

function cloneHands(hands: Tile[][]) {
  return hands.map((h) => [...h]);
}

function cloneTable(table: Meld[][]) {
  return table.map((row) => row.map((m) => ({ ...m, tiles: [...m.tiles] })));
}

export function seatOf(state: Kule101State, userId: string) {
  return userId ? state.seats.findIndex((s) => s.userId === userId && s.type !== 'open') : -1;
}

export function labelTile(tile: Tile, indicator: Tile | null) {
  if (!indicator) return 'taş';
  if (isWild(tile, okeyFace(indicator))) return 'OKEY';
  if (tile.fake) return 'Sahte okey';
  const names = { yellow: 'Sarı', red: 'Kırmızı', black: 'Siyah', blue: 'Mavi' };
  return `${names[tile.color]} ${tile.n}`;
}

/* ------------------------------------------------------------------ */
/* Sorgular (bot ve arayüz de kullanır)                                */
/* ------------------------------------------------------------------ */

/** Atılan taş, bu koltuk için alınabilir mi? */
export function canTakeDiscard(state: Kule101State, seat: number): boolean {
  if (state.phase !== 'playing' || !state.indicator || state.mustDiscard) return false;
  const top = state.discard[state.discard.length - 1];
  if (!top) return false;
  const hand = state.hands[seat];
  const indicator = state.indicator;
  const trial = [...hand, top];
  if (!state.opened[seat]) {
    const series = solveHand(trial, indicator, top);
    if (series && series.points >= 101 && leaveOne(series.groups, trial.length, indicator, 'series', true, top)) return true;
    const pairs = findAutoMelds(trial, indicator, 'pairs', top);
    return pairs.length >= 5 && pairs.some((g) => g.some((t) => t.id === top.id)) && !!leaveOne(pairs, trial.length, indicator, 'pairs', true, top);
  }
  if (attachTargets(state, seat, top).length) return true;
  // Masadaki bir okeyin yerine geçebiliyorsa da işe yarar (okeyi alır).
  if (state.table.some((row) => row.some((m) => swapWildInMeld(m, top, indicator)))) return true;
  if (state.openMode[seat] === 'pairs') {
    const okey = okeyFace(indicator);
    const f = tileFace(top, okey);
    if (f.wild) return false;
    return hand.some((t) => {
      const g = tileFace(t, okey);
      return !g.wild && g.color === f.color && g.n === f.n;
    }) && hand.length >= 2;
  }
  const own = solveHand(trial, indicator, top);
  return !!own && own.groups.some((g) => g.some((t) => t.id === top.id)) && !!leaveOne(own.groups, trial.length, indicator, 'series', false, top);
}

export interface AttachHit {
  meldOwner: number;
  meldId: string;
}

/** Bu taşın işlenebileceği tüm masa perleri. */
export function attachTargets(state: Kule101State, seat: number, tile: Tile): AttachHit[] {
  const indicator = state.indicator;
  const hits: AttachHit[] = [];
  if (!indicator || !state.opened[seat]) return hits;
  for (let owner = 0; owner < 4; owner++) {
    for (const meld of state.table[owner]) {
      if (attachToMeld(meld, tile, indicator)) hits.push({ meldOwner: owner, meldId: meld.id });
    }
  }
  return hits;
}

/** Masadaki bir seriye ya da küte işlenebilen taş. Çiftin eşi ve okeyin yerini tutan taş sayılmaz. Açmamış olmak cezayı kaldırmaz. */
export function islekTile(state: Kule101State, tile: Tile) {
  const indicator = state.indicator;
  if (!indicator || isWild(tile, okeyFace(indicator))) return false;
  for (const row of state.table) {
    for (const meld of row) {
      if (attachToMeld(meld, tile, indicator)) return true;
    }
  }
  return false;
}

/** Yerden alınıp henüz kullanılmamış taş. Elde durdukça önce o kullanılmalı. */
export function heldTakenTile(state: Kule101State, seat: number): Tile | null {
  if (!state.drewFromDiscard || !state.lastDrawnId || state.turn !== seat) return null;
  return state.hands[seat].find((t) => t.id === state.lastDrawnId) ?? null;
}

export function findAttach(state: Kule101State, seat: number): Extract<Kule101Action, { type: 'attach' }> | null {
  if (!state.indicator || !state.opened[seat] || state.hands[seat].length <= 1) return null;
  const okey = okeyFace(state.indicator);
  // Önce alınan taşı, sonra değerli taşları işle
  const first = state.drewFromDiscard ? state.lastDrawnId : null;
  const hand = [...state.hands[seat]].sort((a, b) => (
    (b.id === first ? 1000 : tileValue(b, okey)) - (a.id === first ? 1000 : tileValue(a, okey))
  ));
  // Alınan taş elde durdukça başka taş işlenmez; yoksa alınan taşın gireceği per bozulabilir.
  const held = heldTakenTile(state, seat);
  // Okey kendiliğinden masaya işlenmez: elde tutmak (okeyle bitirmek) çok daha değerli.
  for (const tile of held ? [held] : hand.filter((t) => !isWild(t, okey))) {
    const hit = attachTargets(state, seat, tile)[0];
    if (hit) return { type: 'attach', meldOwner: hit.meldOwner, meldId: hit.meldId, tileId: tile.id };
  }
  return null;
}

export function findSwap(state: Kule101State, seat: number): Extract<Kule101Action, { type: 'swap' }> | null {
  const indicator = state.indicator;
  if (!indicator || !state.opened[seat]) return null;
  const held = heldTakenTile(state, seat);
  for (const tile of held ? [held] : state.hands[seat]) {
    for (let owner = 0; owner < 4; owner++) {
      for (const meld of state.table[owner]) {
        if (swapWildInMeld(meld, tile, indicator)) {
          return { type: 'swap', meldOwner: owner, meldId: meld.id, tileId: tile.id };
        }
      }
    }
  }
  return null;
}

export function autoOpenGroups(state: Kule101State, seat: number, prefer?: 'series' | 'pairs') {
  const none = { mode: 'series' as const, groups: [] as Tile[][] };
  const indicator = state.indicator;
  if (!indicator) return none;
  const hand = state.hands[seat];
  const force = state.drewFromDiscard && state.lastDrawnId
    ? hand.find((t) => t.id === state.lastDrawnId)
    : undefined;
  const series = () => {
    const groups = findAutoMelds(hand, indicator, 'series', force);
    return leaveOne(groups, hand.length, indicator, 'series', true, force) ?? groups;
  };
  const pairs = () => {
    const groups = findAutoMelds(hand, indicator, 'pairs', force);
    return leaveOne(groups, hand.length, indicator, 'pairs', true, force) ?? groups;
  };
  if (prefer === 'pairs') return { mode: 'pairs' as const, groups: pairs() };
  if (prefer === 'series') return { mode: 'series' as const, groups: series() };
  const s = series();
  if (canOpen(s, indicator, 'series')) return { mode: 'series' as const, groups: s };
  const p = pairs();
  if (canOpen(p, indicator, 'pairs')) return { mode: 'pairs' as const, groups: p };
  return { mode: 'series' as const, groups: s };
}

/** Açılmış oyuncunun yeni per kurabileceği taş grupları. */
export function autoMeldGroups(state: Kule101State, seat: number): Tile[][] {
  const indicator = state.indicator;
  if (!indicator) return [];
  const hand = state.hands[seat];
  const force = state.drewFromDiscard && state.lastDrawnId
    ? hand.find((t) => t.id === state.lastDrawnId)
    : undefined;
  if (state.openMode[seat] === 'pairs') {
    // Çiftle açan yalnızca yeni çift açabilir. Okeyi boşa harcamamak için doğal çiftler.
    const okey = okeyFace(indicator);
    const natural = solvePairs(hand, indicator, force).filter((g) => g.every((t) => !isWild(t, okey)));
    const groups = leaveOne(natural, hand.length, indicator, 'pairs', false, force) ?? [];
    if (force && !groups.some((g) => g.some((t) => t.id === force.id))) return [];
    return groups;
  }
  const solved = solveHand(hand, indicator, force) ?? (force ? null : solveHand(hand, indicator));
  if (!solved) return [];
  const groups = leaveOne(solved.groups, hand.length, indicator, 'series', false, force) ?? [];
  if (force && !groups.some((g) => g.some((t) => t.id === force.id))) return [];
  return groups;
}

export function handMeldScore(state: Kule101State, seat: number) {
  if (!state.indicator) return 0;
  return solveHand(state.hands[seat], state.indicator)?.points ?? 0;
}

export function matchOver(state: Kule101State) {
  const hands = state.handLimit || HANDS;
  return state.phase === 'finished' && state.handNo >= hands;
}

/* ------------------------------------------------------------------ */
/* Süre / bot yardımcıları                                              */
/* ------------------------------------------------------------------ */

/** Süre dolduğunda alınmış ama kullanılmamış atılan taşı geri bırakır. */
export function releaseTakenDiscard(state: Kule101State): Kule101State {
  const seat = state.turn;
  if (!state.drewFromDiscard || !state.lastDrawnId) return state;
  const pulled = take(state.hands[seat], state.lastDrawnId);
  if (!pulled) return state;
  const hands = cloneHands(state.hands);
  hands[seat] = pulled.next;
  return {
    ...state,
    hands,
    discard: [...state.discard, pulled.tile],
    discardBy: [...(state.discardBy ?? []), (seat + 1) % 4], // atan: sıradaki değil önceki oyuncu
    mustDiscard: false,
    drewFromDiscard: false,
    lastDrawnId: null,
    lastText: `${state.seats[seat].name} alınan taşı geri bıraktı.`,
    version: state.version + 1,
  };
}

/* ------------------------------------------------------------------ */
/* Ana hamle işleyici                                                   */
/* ------------------------------------------------------------------ */

const PLAY_ACTIONS = new Set(['drawPile', 'takeDiscard', 'returnDiscard', 'discard', 'open', 'meld', 'attach', 'swap', 'autoAttach']);

export function applyAction(state: Kule101State, action: Kule101Action, actorId: string): Kule101State {
  const next = applyInner(state, action, actorId);
  if (PLAY_ACTIONS.has(action.type)) {
    const seat = seatOf(state, actorId);
    const s = seat >= 0 ? next.seats[seat] : null;
    if (s && s.type === 'human' && (s.auto || next.missed[seat] > 0)) {
      const seats = next.seats.map((x, i) => (i === seat ? { ...x, auto: false } : x));
      const missed = next.missed.map((m, i) => (i === seat ? 0 : m));
      // Kontrolü geri alan oyuncu, otomatik oyunun kısa süresiyle kalmasın: turunu bitirecek süre verilir.
      const stillMine = s.auto && next.phase === 'playing' && next.turn === seat;
      const turnDeadline = stillMine ? Math.max(next.turnDeadline, Date.now() + HUMAN_TURN_MS) : next.turnDeadline;
      return { ...next, seats, missed, turnDeadline };
    }
  }
  return next;
}

function applyInner(state: Kule101State, action: Kule101Action, actorId: string): Kule101State {
  switch (action.type) {
    case 'start':
      if (state.phase !== 'lobby') throw new Error('Masa zaten başladı.');
      return applyInner(state, { type: 'begin', fillBots: true }, actorId);

    case 'begin': {
      if (state.phase !== 'lobby') throw new Error('Masa zaten başladı.');
      if (state.hostId !== actorId) throw new Error('Masayı kuran başlatır.');
      const humans = state.seats.filter((s) => s.type === 'human').length;
      if (!humans) throw new Error('Masada oyuncu yok.');
      if (!action.fillBots && humans < 4) throw new Error('Dört oyuncu yok. Botla doldurarak başlatabilirsin.');
      const seats = action.fillBots ? fillBots(state.seats) : state.seats;
      if (seats.some((s) => s.type === 'open')) throw new Error('Önce dört oyuncu gelsin ya da botla doldur.');
      const handLimit = HAND_CHOICES.includes(action.hands as 3 | 5 | 7 | 9 | 11) ? action.hands! : HANDS;
      return dealHand({ ...state, seats, handNo: 1, totals: [0, 0, 0, 0], sheet: [], dealer: 0, handLimit });
    }

    case 'nextHand': {
      if (state.phase !== 'finished') throw new Error('El bitmedi.');
      if (!state.seats.some((s) => s.userId === actorId)) throw new Error('Bu masada değilsin.');
      // 11. el bittiyse yeni bir oyun başlar.
      if (matchOver(state)) {
        return dealHand({ ...state, totals: [0, 0, 0, 0], sheet: [], dealer: (state.dealer + 3) % 4, handNo: 1 });
      }
      return dealHand({ ...state, dealer: (state.dealer + 3) % 4, handNo: state.handNo + 1 });
    }

    case 'join': {
      if (state.phase !== 'lobby') throw new Error('Bu masa başlamış. Bir botun yerine oturabilirsin.');
      if (seatOf(state, actorId) >= 0) return state;
      const open = state.seats.findIndex((s) => s.type === 'open');
      if (open < 0) throw new Error('Masa dolu.');
      const name = action.name || 'Oyuncu';
      const seats = state.seats.map((s, i) => (
        i === open ? { ...s, type: 'human' as const, userId: actorId, name } : s
      ));
      return {
        ...state,
        seats,
        lastText: `${name} masaya oturdu. ${seats.filter((s) => s.type === 'human').length}/4`,
        version: state.version + 1,
      };
    }

    case 'vacate': {
      if (state.phase !== 'lobby') throw new Error('Oyun başladıktan sonra koltuk böyle boşalmaz.');
      const seats = state.seats.map((s) => (
        s.userId === actorId ? { ...s, type: 'open' as const, userId: '', name: 'Boş' } : s
      ));
      const nextHost = seats.find((s) => s.type === 'human');
      return {
        ...state,
        seats,
        hostId: state.hostId === actorId ? (nextHost?.userId || state.hostId) : state.hostId,
        lastText: 'Bir oyuncu masadan kalktı.',
        version: state.version + 1,
      };
    }

    case 'leave': {
      const who = action.userId || actorId;
      if (who !== actorId && state.hostId !== actorId) throw new Error('Başkasını masadan kaldıramazsın.');
      const seat = seatOf(state, who);
      if (seat < 0) return state;
      if (state.phase === 'lobby') return applyInner(state, { type: 'vacate' }, who);
      // Oyun sürerken koltuğu bot devralır.
      const name = state.seats[seat].name;
      const seats = state.seats.map((s, i) => (
        i === seat ? { seat: i, type: 'bot' as const, userId: `bot_${i}`, name: `${name} (Bot)` } : s
      ));
      const humans = seats.filter((s) => s.type === 'human');
      const hostId = state.hostId === who ? (humans[0]?.userId || state.hostId) : state.hostId;
      return {
        ...state,
        seats,
        hostId,
        missed: (state.missed ?? [0, 0, 0, 0]).map((m, i) => (i === seat ? 0 : m)),
        turnDeadline: state.turn === seat && state.phase === 'playing' ? Date.now() + BOT_TURN_MS : state.turnDeadline,
        lastText: `${name} masadan ayrıldı, yerine bot geçti.`,
        version: state.version + 1,
      };
    }

    case 'sit': {
      if (state.phase === 'lobby') throw new Error('Oyun başlayınca bir botun yerine oturabilirsin.');
      if (seatOf(state, actorId) >= 0) return state;
      const wanted = action.seat;
      const bot = wanted !== undefined
        ? (state.seats[wanted]?.type === 'bot' ? wanted : -1)
        : state.seats.findIndex((s) => s.type === 'bot');
      if (bot < 0) throw new Error(wanted !== undefined ? 'Bu koltukta bot yok.' : 'Boş koltuk yok.');
      const name = action.name || 'Oyuncu';
      const old = state.seats[bot].name;
      const seats = state.seats.map((s, i) => (
        i === bot ? { seat: i, type: 'human' as const, userId: actorId, name, auto: false } : s
      ));
      return {
        ...state,
        seats,
        missed: (state.missed ?? [0, 0, 0, 0]).map((m, i) => (i === bot ? 0 : m)),
        turnDeadline: state.phase === 'playing' && state.turn === bot ? Date.now() + HUMAN_TURN_MS : state.turnDeadline,
        lastText: `${name} ${old} yerine oturdu.`,
        version: state.version + 1,
      };
    }

    case 'reset': {
      if (state.hostId !== actorId) throw new Error('Oyunu masayı kuran sıfırlar.');
      if (state.phase === 'lobby') throw new Error('Oyun daha başlamadı.');
      const dealt = dealHand({ ...state, handNo: 1, totals: [0, 0, 0, 0], sheet: [], dealer: 0 });
      return { ...dealt, lastText: 'Oyun başa alındı.' };
    }

    case 'endMatch': {
      if (state.hostId !== actorId) throw new Error('Oyunu masayı kuran bitirir.');
      if (state.phase === 'lobby') throw new Error('Oyun daha başlamadı.');
      const who = state.seats.find((s) => s.userId === actorId);
      const done = state.phase === 'playing' ? finishHand(state, null) : state;
      return {
        ...done,
        phase: 'finished',
        handNo: state.handLimit || HANDS,
        turnDeadline: 0,
        lastText: `${who?.name || 'Oyuncu'} oyunu bitirdi.`,
        version: done.version + 1,
      };
    }

    case 'hurry':
      // Süre kontrolü sunucudaki tick() ile yapılır (bot.ts).
      return state;
  }

  return playAction(state, action, actorId);
}

function playAction(state: Kule101State, action: Kule101Action, actorId: string): Kule101State {
  if (state.phase !== 'playing' || !state.indicator) throw new Error('Oyun başlamadı.');
  const indicator = state.indicator;
  const seat = seatOf(state, actorId);
  if (seat < 0) throw new Error('Bu masada yerin yok.');
  if (seat !== state.turn) throw new Error('Sıra sende değil.');
  const name = state.seats[seat].name;
  const hand = state.hands[seat];

  switch (action.type) {
    case 'drawPile': {
      if (state.mustDiscard) throw new Error('Önce taş at.');
      if (!state.pile.length) return finishHand(state, null);
      const [tile, ...pile] = state.pile;
      const hands = cloneHands(state.hands);
      hands[seat] = [...hand, tile];
      return {
        ...state,
        pile,
        hands,
        mustDiscard: true,
        drewFromDiscard: false,
        lastDrawnId: tile.id,
        lastText: `${name} yerden çekti.`,
        version: state.version + 1,
      };
    }

    case 'takeDiscard': {
      if (state.mustDiscard) throw new Error('Önce taş at.');
      const top = state.discard[state.discard.length - 1];
      if (!top) throw new Error('Ortada atılan taş yok.');
      if (state.opened[seat] && !canTakeDiscard(state, seat)) throw new Error('Bu taş işine yaramaz.');
      const hands = cloneHands(state.hands);
      hands[seat] = [...hand, top];
      return {
        ...state,
        discard: state.discard.slice(0, -1),
        discardBy: (state.discardBy ?? []).slice(0, state.discard.length - 1),
        hands,
        mustDiscard: true,
        drewFromDiscard: true,
        lastDrawnId: top.id,
        lastText: `${name} atılan taşı aldı.`,
        version: state.version + 1,
      };
    }

    case 'returnDiscard': {
      if (!state.drewFromDiscard || !state.lastDrawnId || !hand.some((t) => t.id === state.lastDrawnId)) {
        throw new Error('Geri bırakılacak taş yok.');
      }
      if (hand.length <= 1) throw new Error('Son taşını atarak bitir.');
      // Süre yenilenmez: al-bırak ile tur sonsuza uzatılamasın. Süre dolarsa sunucu çekip atar.
      const back = releaseTakenDiscard(state);
      if (state.opened[seat]) return back;
      return {
        ...back,
        ...addFine(back, seat, 'Yanlış el açtı'),
        lastText: `${name} açamadı. +101.`,
      };
    }

    case 'open': {
      if (!state.mustDiscard) throw new Error('Önce taş çek.');
      if (state.opened[seat]) throw new Error('Zaten açtın.');
      const groups = action.groups;
      checkGroupsInHand(hand, groups);
      const lens = groups.map((g) => g.length);
      const pairs = lens.length > 0 && lens.every((n) => n === 2);
      if (!pairs && lens.some((n) => n < 3)) throw new Error('Çift ve seri karışık açılamaz.');
      const mode = pairs ? 'pairs' : 'series';
      if (!canOpen(groups, indicator, mode)) {
        if (!pairs && !groups.every((g) => isValidMeld(g, indicator))) throw new Error('Geçersiz per var.');
        throw new Error(pairs ? 'En az 5 çift gerekir.' : 'Açmak için 101 puan gerekir.');
      }
      const ids = new Set(groups.flat().map((t) => t.id));
      if (state.drewFromDiscard && state.lastDrawnId && !ids.has(state.lastDrawnId)) {
        throw new Error('Aldığın taşı açılışa katmalısın.');
      }
      if (ids.size >= hand.length) throw new Error('Atmak için elinde en az bir taş kalmalı.');
      const hands = cloneHands(state.hands);
      hands[seat] = hand.filter((t) => !ids.has(t.id));
      const table = cloneTable(state.table);
      table[seat] = groups.map((tiles, i) => {
        const arranged = arrangeMeld(tiles, indicator);
        return {
          id: `m${seat}-${state.version}-${i}`,
          type: arranged?.type ?? (pairs ? 'pair' : 'run'),
          tiles: arranged?.tiles ?? tiles,
        } as Meld;
      });
      const opened = state.opened.map((o, i) => (i === seat ? true : o));
      const openMode = state.openMode.map((m, i) => (i === seat ? mode : m));
      const openPoints = [0, 1, 2, 3].map((i) => (
        i === seat ? (pairs ? groups.length : groupsPoints(groups, indicator)) : (state.openPoints?.[i] ?? 0)
      ));
      const freshOpen = [0, 1, 2, 3].map((i) => (i === seat ? true : !!(state.freshOpen ?? [])[i]));
      const lastText = pairs
        ? `${name} ${groups.length} çift ile açtı.`
        : `${name} ${groupsPoints(groups, indicator)} puan ile açtı.`;
      return { ...state, hands, table, opened, openMode, openPoints, freshOpen, lastText, version: state.version + 1 };
    }

    case 'meld': {
      if (!state.mustDiscard) throw new Error('Önce taş çek.');
      if (!state.opened[seat]) throw new Error('Önce elini aç.');
      const groups = action.groups;
      if (!groups.length) throw new Error('Per yok.');
      checkGroupsInHand(hand, groups);
      const pairMode = state.openMode[seat] === 'pairs';
      for (const g of groups) {
        if (pairMode) {
          if (g.length !== 2 || !isValidPair(g, indicator)) throw new Error('Çiftle açan yalnızca çift açabilir.');
        } else if (g.length < 3 || !(isValidSet(g, indicator) || isValidRun(g, indicator))) {
          throw new Error(g.length === 2 ? 'Seriyle açan çift açamaz.' : 'Geçersiz per var.');
        }
      }
      const ids = new Set(groups.flat().map((t) => t.id));
      if (ids.size >= hand.length) throw new Error('Atmak için elinde en az bir taş kalmalı.');
      const hands = cloneHands(state.hands);
      hands[seat] = hand.filter((t) => !ids.has(t.id));
      const table = cloneTable(state.table);
      groups.forEach((tiles, i) => {
        const arranged = pairMode ? { type: 'pair' as const, tiles } : arrangeMeld(tiles, indicator)!;
        table[seat].push({ id: `m${seat}-${state.version}-n${i}`, type: arranged.type, tiles: arranged.tiles });
      });
      const lastText = pairMode ? `${name} ${groups.length} çift daha açtı.` : `${name} yeni per açtı.`;
      return { ...state, hands, table, lastText, version: state.version + 1 };
    }

    case 'attach': {
      if (!state.opened[seat]) throw new Error('Önce elini aç.');
      if (!state.mustDiscard) throw new Error('Önce taş çek.');
      if (hand.length <= 1) throw new Error('Son taşı atarak bitirmelisin.');
      const pulled = take(hand, action.tileId);
      if (!pulled) throw new Error('Taş elinde değil.');
      const table = cloneTable(state.table);
      const meld = table[action.meldOwner]?.find((m) => m.id === action.meldId);
      if (!meld) throw new Error('Per bulunamadı.');
      if (meld.type === 'pair') throw new Error('Çiftlere taş işlenmez.');
      const tiles = attachToMeld(meld, pulled.tile, indicator);
      if (!tiles) throw new Error('Bu taş buraya işlemez.');
      meld.tiles = tiles;
      const hands = cloneHands(state.hands);
      hands[seat] = pulled.next;
      return { ...state, hands, table, lastText: `${name} işledi.`, version: state.version + 1 };
    }

    case 'swap': {
      if (!state.opened[seat]) throw new Error('Önce elini aç.');
      if (!state.mustDiscard) throw new Error('Önce taş çek.');
      const pulled = take(hand, action.tileId);
      if (!pulled) throw new Error('Taş elinde değil.');
      const table = cloneTable(state.table);
      const meld = table[action.meldOwner]?.find((m) => m.id === action.meldId);
      if (!meld) throw new Error('Per bulunamadı.');
      const swapped = swapWildInMeld(meld, pulled.tile, indicator);
      if (!swapped) throw new Error('Okeyin yerine bu taş geçmez.');
      meld.tiles = swapped.tiles;
      const hands = cloneHands(state.hands);
      hands[seat] = [...pulled.next, swapped.wild];
      return { ...state, hands, table, lastText: `${name} okeyi aldı.`, version: state.version + 1 };
    }

    case 'autoAttach': {
      if (!state.mustDiscard) throw new Error('Önce taş çek.');
      if (!state.opened[seat]) throw new Error('Önce elini aç.');
      let cur = state;
      let moved = 0;
      for (let i = 0; i < 40; i++) {
        const hit = findSwap(cur, seat) ?? findAttach(cur, seat);
        if (!hit) break;
        cur = playAction(cur, hit, actorId);
        moved++;
      }
      if (!moved) throw new Error('İşlenecek taş yok.');
      return cur;
    }

    case 'discard': {
      if (!state.mustDiscard) throw new Error('Önce taş çek.');
      const pulled = take(hand, action.tileId);
      if (!pulled) throw new Error('Taş elinde değil.');
      const heldTaken = !!(state.drewFromDiscard && state.lastDrawnId && hand.some((t) => t.id === state.lastDrawnId));
      if (heldTaken && pulled.tile.id !== state.lastDrawnId) {
        throw new Error(state.opened[seat] ? 'Aldığın taşı işlemelisin ya da geri bırakmalısın.' : 'Açamazsan aldığın taşı geri bırak.');
      }
      // Açmış oyuncu aldığı taşı kullanmadan atamaz (çekmeden tur geçirmek olurdu); son taşsa bitirir.
      if (heldTaken && state.opened[seat] && pulled.next.length > 0) {
        throw new Error('Aldığın taşı işlemelisin ya da geri bırakmalısın.');
      }
      const hands = cloneHands(state.hands);
      hands[seat] = pulled.next;
      const discard = [...state.discard, pulled.tile];
      const discardBy = [...(state.discardBy ?? []).slice(0, state.discard.length), seat];
      const finishing = pulled.next.length === 0;
      const okeyOut = isWild(pulled.tile, okeyFace(indicator));
      let fine = '';
      let marked = { penalties: [...(state.penalties ?? [0, 0, 0, 0])], penaltyNotes: state.penaltyNotes ?? [[], [], [], []] };
      const failedOpen = heldTaken && !state.opened[seat];
      if (failedOpen) {
        marked = addFine({ ...state, ...marked }, seat, 'Yanlış el açtı');
        fine = ' +101 açamadı.';
      } else if (!finishing && okeyOut) {
        marked = addFine({ ...state, ...marked }, seat, 'Okey attı');
        fine = ' +101 okey cezası.';
      } else if (!finishing && islekTile(state, pulled.tile)) {
        marked = addFine({ ...state, ...marked }, seat, 'İşlek taş attı');
        fine = ' +101 işlek cezası.';
      }
      const penalties = marked.penalties;
      const penaltyNotes = marked.penaltyNotes;
      const lastText = `${name} ${labelTile(pulled.tile, indicator)} attı.${fine}`;
      if (finishing) {
        return finishHand({ ...state, hands, discard, discardBy, penalties, penaltyNotes, lastText }, seat, okeyOut);
      }
      if (!state.pile.length) {
        // Yer bitti: son taş atılınca el kapanır.
        return finishHand({ ...state, hands, discard, discardBy, penalties, penaltyNotes, lastText }, null);
      }
      const nextSeat = NEXT(seat);
      return {
        ...state,
        hands,
        discard,
        discardBy,
        penalties,
        penaltyNotes,
        freshOpen: [false, false, false, false],
        turn: nextSeat,
        mustDiscard: false,
        drewFromDiscard: false,
        lastDrawnId: null,
        turnDeadline: deadlineFor(state.seats[nextSeat]),
        lastText,
        version: state.version + 1,
      };
    }
  }
  return state;
}

function checkGroupsInHand(hand: Tile[], groups: Tile[][]) {
  const have = new Set(hand.map((t) => t.id));
  const seen = new Set<string>();
  for (const g of groups) {
    for (const t of g) {
      if (!have.has(t.id)) throw new Error('Taş elinde değil.');
      if (seen.has(t.id)) throw new Error('Aynı taş iki kez kullanılmış.');
      seen.add(t.id);
    }
  }
}

/* ------------------------------------------------------------------ */
/* El sonu ve puanlama                                                  */
/* ------------------------------------------------------------------ */

/**
 * Bitiren −101. Okeyle bitiş ve elden bitiş bunu ve cezaları 2’ye çıkarır; ikisi birden 4.
 * Elden: oyuncu o turda, daha önce açmadan, taşlarını indirip biter.
 * Açan, ıstakasında kalan sayıların toplamını yazar. Açmayan 202 yazar, ele bakılmaz.
 * El sonunda ıstakada kalan puanlar artı yazılır. Açmayan 202. Ceza puanları da artıdır: +101.
 * Bitiren −101; okeyle veya elden −202, ikisi birden −404. Seçilen el sayısında en düşük toplam kazanır.
 */
export function finishHand(state: Kule101State, winner: number | null, okeyOut = false): Kule101State {
  const okey = state.indicator ? okeyFace(state.indicator) : { color: 'yellow' as const, n: 1 };
  const fines = [...(state.penalties ?? [0, 0, 0, 0])];
  const pairsOut = winner !== null && state.openMode[winner] === 'pairs';
  const elden = winner !== null
    && !!(state.freshOpen ?? [])[winner]
    && !pairsOut;
  let mult = 1;
  if (winner !== null && okeyOut) mult *= 2;
  if (elden) mult *= 2;
  if (pairsOut) mult *= 2;
  /** Elde kalan: sayılar toplamı (kat ile), elde kalan okey 101. Çiftle açan kaybedenin cezası 2 kat. */
  const rest = (i: number) => {
    const hand = state.hands[i];
    const wilds = hand.filter((t) => isWild(t, okey)).length;
    const sum = hand.reduce((s, t) => (isWild(t, okey) ? s : s + tileValue(t, okey)), 0);
    const pairsLoser = state.openMode[i] === 'pairs' ? 2 : 1;
    return sum * mult * pairsLoser + wilds * 101;
  };
  const add = [0, 0, 0, 0];
  if (winner !== null) {
    add[winner] = -101 * mult + fines[winner];
    for (let i = 0; i < 4; i++) {
      if (i === winner) continue;
      add[i] = (state.opened[i] ? rest(i) : 202 * mult) + fines[i];
    }
  } else if (state.opened.some(Boolean)) {
    for (let i = 0; i < 4; i++) add[i] = (state.opened[i] ? rest(i) : 202) + fines[i];
  } else {
    for (let i = 0; i < 4; i++) add[i] = fines[i];
  }
  const totals = state.totals.map((n, i) => n + add[i]);
  const sheet = [...(state.sheet ?? []), add];
  const notes = [0, 1, 2, 3].map((i) => [...(state.penaltyNotes?.[i] ?? [])]);
  const result: HandResult = { winner, mult, add, fines, notes, okeyOut, elden, pairsOut };
  const line = add.map((n, i) => `${state.seats[i].name} ${n > 0 ? '+' : ''}${n}`).join(' · ');
  const tags = [
    okeyOut ? 'okeyle' : '',
    elden ? 'elden' : '',
    pairsOut ? 'çiftten' : '',
  ].filter(Boolean);
  const how = tags.length ? ` (${tags.join(' ve ')} bitirdi, puanlar ${mult} kat)` : '';
  return {
    ...state,
    phase: 'finished',
    totals,
    sheet,
    penalties: [0, 0, 0, 0],
    penaltyNotes: [[], [], [], []],
    freshOpen: [false, false, false, false],
    result,
    lastDrawnId: null,
    mustDiscard: false,
    drewFromDiscard: false,
    turnDeadline: 0,
    lastText: winner !== null
      ? `${state.seats[winner].name} bitirdi${how}. ${line}`
      : 'Istaka bitti, el berabere. ' + line,
    version: state.version + 1,
  };
}

/* ------------------------------------------------------------------ */
/* Görünüm                                                              */
/* ------------------------------------------------------------------ */

const HIDDEN = (id: string): Tile => ({ id, fake: false, color: 'black', n: 0 });

/** Herkese açık görünüm: hiçbir elin ve yerin içeriği görünmez. */
export function redact(state: Kule101State): Kule101State {
  return {
    ...state,
    hands: state.hands.map((hand, s) => hand.map((_, i) => HIDDEN(`h${s}-${i}`))),
    pile: state.pile.map((_, i) => HIDDEN(`p${i}`)),
  };
}

/** Oyuncunun kendi eli açık, gerisi gizli. */
export function publicView(state: Kule101State, userId: string): Kule101State {
  const mine = seatOf(state, userId);
  const hidden = redact(state);
  if (mine < 0) return hidden;
  return { ...hidden, hands: hidden.hands.map((h, i) => (i === mine ? state.hands[i] : h)) };
}

export { meldPoints, classifyMeld, isValidPair, isValidRun, isValidSet };
