import { canOpen, classifyMeld, findAutoMelds, groupsPoints, isValidMeld, meldPoints, swapWildInMeld } from './melds';
import { buildDeck, isWild, okeyFace, shuffle, tileValue, type Tile } from './tiles';
import type { OkeyPlusAction, OkeyPlusState, Meld, SeatPlayer } from './types';

export const TOTAL_HANDS = 11;
export const HUMAN_TURN_MS = 30_000;
export const BOT_TURN_MS = 2_500;

/** Bot isimleri — bilgisayar olduklarını belli eden isimler */
const BOT_NAMES = ['🤖 Bot Ali', '🤖 Bot Zeynep', '🤖 Bot Hasan', '🤖 Bot Fatma'];

export function deadlineFor(seat?: { type: string }): number {
  return Date.now() + (seat?.type === 'bot' ? BOT_TURN_MS : HUMAN_TURN_MS);
}

export function waitingTable(hostId: string, name: string): OkeyPlusState {
  const seats: SeatPlayer[] = [0, 1, 2, 3].map((seat) =>
    seat === 0
      ? { seat, type: 'human', userId: hostId, name }
      : { seat, type: 'open', userId: '', name: 'Boş Koltuk' }
  );
  return emptyLobby(hostId, seats, 'Oyuncular bekleniyor. İstersen botla doldurup başlat.');
}

export function emptyLobby(hostId: string, seats: SeatPlayer[], lastText = 'Masa kuruldu.'): OkeyPlusState {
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
    hands: [[], [], [], []],
    opened: [false, false, false, false],
    openMode: [null, null, null, null],
    table: [[], [], [], []],
    totals: [0, 0, 0, 0],
    handNo: 0,
    turnDeadline: 0,
    lastDrawnId: null,
    lastText,
    version: 1,
  };
}

export function fillBots(seats: SeatPlayer[]): SeatPlayer[] {
  let botIdx = 0;
  return [0, 1, 2, 3].map((i) => {
    const s = seats.find((x) => x.seat === i) || seats[i];
    if (s && s.type === 'human' && s.userId) return { ...s, seat: i };
    const name = BOT_NAMES[botIdx % BOT_NAMES.length];
    botIdx++;
    return { seat: i, type: 'bot' as const, userId: `bot_${i}`, name };
  });
}

/**
 * 101 dağıtımı, 106 taş:
 * gösterge 1, başlayan 22, diğerleri 21, yerde 20.
 * Başlayan bir taş atınca herkeste 21 taş kalır.
 */
export function dealHand(state: OkeyPlusState): OkeyPlusState {
  const deck = shuffle(buildDeck());

  // Gösterge sahte okey olamaz; sahte çıkarsa destenin altına gömülür.
  const buried: Tile[] = [];
  let indicator = deck.pop()!;
  while (indicator.fake && deck.length) {
    buried.push(indicator);
    indicator = deck.pop()!;
  }
  deck.unshift(...buried);

  const starter = (state.dealer + 3) % 4;
  const hands: Tile[][] = [[], [], [], []];
  for (let s = 0; s < 4; s++) {
    hands[s] = deck.splice(0, s === starter ? 22 : 21);
  }

  return {
    ...state,
    phase: 'playing',
    turn: starter,
    mustDiscard: true, // başlayan oyuncu önce atacak
    drewFromDiscard: false,
    indicator,
    pile: deck,
    discard: [],
    hands,
    opened: [false, false, false, false],
    openMode: [null, null, null, null],
    table: [[], [], [], []],
    lastDrawnId: null,
    turnDeadline: deadlineFor(state.seats[starter]),
    lastText: `${state.seats[starter].name} 22 taşla başlar. Birini atınca herkeste 21 taş kalır.`,
    version: state.version + 1,
  };
}

function take(hand: Tile[], id: string): { tile: Tile; next: Tile[] } | null {
  const i = hand.findIndex((t) => t.id === id);
  if (i < 0) return null;
  const tile = hand[i];
  const next = [...hand];
  next.splice(i, 1);
  return { tile, next };
}

function cloneHands(hands: Tile[][]): Tile[][] {
  return hands.map((h) => [...h]);
}

/** Sıra dolan oyuncu için zorunlu taş at */
function rushTurn(state: OkeyPlusState): OkeyPlusState {
  const acting = state.turn;
  const actor = state.seats[acting];
  if (!actor || state.phase !== 'playing') return state;

  if (state.drewFromDiscard && !state.opened[acting]) {
    const back = releaseTakenDiscard(state);
    return { ...back, turnDeadline: deadlineFor(actor) };
  }

  if (!state.mustDiscard) {
    if (!state.pile.length) return finishHand(state, null);
    return applyAction(state, { type: 'drawPile' }, actor.userId);
  }

  const tileId = state.hands[acting][state.hands[acting].length - 1]?.id;
  if (!tileId) return state;

  const pulled = take(state.hands[acting], tileId);
  if (!pulled) return state;

  const hands = cloneHands(state.hands);
  hands[acting] = pulled.next;
  const discard = [...state.discard, pulled.tile];
  const lastText = `${actor.name} süresi doldu, ${labelTile(pulled.tile, state.indicator)} attı.`;

  if (!hands[acting].length) return finishHand({ ...state, hands, discard, lastText }, acting);

  const nextSeat = (acting + 3) % 4; // counter-clockwise
  return {
    ...state,
    hands,
    discard,
    turn: nextSeat,
    mustDiscard: false,
    drewFromDiscard: false,
    lastDrawnId: null,
    turnDeadline: deadlineFor(state.seats[nextSeat]),
    lastText,
    version: state.version + 1,
  };
}

/** Duplicate ID'leri düzelt (race condition'lara karşı) */
export function uniqueTileIds(state: OkeyPlusState): OkeyPlusState {
  const seen = new Set<string>();
  let changed = false;
  const fix = (tile: Tile): Tile => {
    if (!seen.has(tile.id)) {
      seen.add(tile.id);
      return tile;
    }
    changed = true;
    const stem = tile.fake ? `${tile.color}-j` : `${tile.color}-${tile.n}`;
    let n = 2;
    let id = `${stem}-${n}`;
    while (seen.has(id)) { n++; id = `${stem}-${n}`; }
    seen.add(id);
    return { ...tile, id };
  };

  const hands = state.hands.map((hand) => hand.map(fix));
  const pile = state.pile.map(fix);
  const discard = state.discard.map(fix);
  const indicator = state.indicator ? fix(state.indicator) : null;
  const table = state.table.map((melds) =>
    melds.map((meld) => ({ ...meld, tiles: meld.tiles.map(fix) }))
  );

  if (!changed) return state;
  return { ...state, hands, pile, discard, indicator, table };
}

export function applyAction(state: OkeyPlusState, action: OkeyPlusAction, actorId: string): OkeyPlusState {
  state = uniqueTileIds(state);

  /* ─── Lobi aksiyonları ─── */

  if (action.type === 'join') {
    if (state.phase !== 'lobby') throw new Error('Masa başladı, yerine otur.');
    if (state.seats.some((s) => s.userId === actorId)) return state;
    const open = state.seats.findIndex((s) => s.type === 'open');
    if (open < 0) throw new Error('Masa dolu.');
    const seats = state.seats.map((s, i) =>
      i === open ? { ...s, type: 'human' as const, userId: actorId, name: action.name || 'Oyuncu' } : s
    );
    return {
      ...state, seats,
      lastText: `${action.name || 'Oyuncu'} masaya oturdu. ${seats.filter(s => s.type === 'human').length}/4`,
      version: state.version + 1,
    };
  }

  if (action.type === 'vacate') {
    if (state.phase !== 'lobby') throw new Error('Oyun başladıktan sonra boşalamaz.');
    const seats = state.seats.map((s) =>
      s.userId === actorId ? { ...s, type: 'open' as const, userId: '', name: 'Boş Koltuk' } : s
    );
    const nextHost = seats.find((s) => s.type === 'human');
    return {
      ...state, seats,
      hostId: state.hostId === actorId ? (nextHost?.userId || state.hostId) : state.hostId,
      lastText: 'Bir oyuncu masadan kalktı.',
      version: state.version + 1,
    };
  }

  if (action.type === 'begin') {
    if (state.phase !== 'lobby') throw new Error('Masa zaten başladı.');
    if (state.hostId !== actorId) throw new Error('Masayı kuran başlatır.');
    const humans = state.seats.filter((s) => s.type === 'human').length;
    if (!humans) throw new Error('Masada oyuncu yok.');
    if (!action.fillBots && humans < 4) throw new Error('4 oyuncu lazım. Botla doldur veya bekle.');
    const seats = action.fillBots ? fillBots(state.seats) : state.seats;
    if (seats.some((s) => s.type === 'open')) throw new Error('Önce tüm koltuklar dolsun.');
    return dealHand({ ...state, seats, handNo: 1 });
  }

  if (action.type === 'sit') {
    // Oyun sırasında bota katıl
    if (state.seats.some((s) => s.userId === actorId)) return state;
    const bot = state.seats.findIndex((s) => s.type === 'bot');
    if (bot < 0) throw new Error('Boş bot koltuk yok.');
    const seats = state.seats.map((s, i) =>
      i === bot ? { ...s, type: 'human' as const, userId: actorId, name: action.name || 'Oyuncu' } : s
    );
    return {
      ...state, seats,
      lastText: `${action.name || 'Oyuncu'} ${state.seats[bot].name} yerine oturdu.`,
      version: state.version + 1,
    };
  }

  if (action.type === 'nextHand') {
    if (state.phase !== 'finished') throw new Error('El bitmedi.');
    if (state.handNo >= TOTAL_HANDS) {
      return dealHand({
        ...state,
        totals: [0, 0, 0, 0],
        dealer: (state.dealer + 1) % 4,
        handNo: 1,
      });
    }
    return dealHand({ ...state, dealer: (state.dealer + 1) % 4, handNo: state.handNo + 1 });
  }

  if (action.type === 'reset') {
    if (state.hostId !== actorId) throw new Error('Oyunu masayı kuran sıfırlar.');
    if (state.phase === 'lobby') throw new Error('Oyun daha başlamadı.');
    const dealt = dealHand({ ...state, totals: [0, 0, 0, 0], dealer: 0, handNo: 1 });
    return { ...dealt, lastText: 'Oyun başa alındı.' };
  }

  if (action.type === 'endMatch') {
    if (!state.seats.some((s) => s.userId === actorId)) throw new Error('Bu masada değilsin.');
    if (state.phase === 'lobby') throw new Error('Oyun başlamadı.');
    const who = state.seats.find((s) => s.userId === actorId);
    const done = state.phase === 'playing' ? finishHand(state, null) : state;
    return { ...done, phase: 'finished', handNo: TOTAL_HANDS, turnDeadline: 0, lastText: `${who?.name || 'Oyuncu'} oyunu bitirdi.` };
  }

  if (action.type === 'leave') {
    const seat = state.seats.findIndex((s) => s.userId === actorId);
    if (seat < 0) throw new Error('Bu masada değilsin.');
    const seats = state.seats.map((s, i) => (
      i === seat
        ? { ...s, type: 'bot' as const, userId: `bot_${i}`, name: BOT_NAMES[i % BOT_NAMES.length] }
        : s
    ));
    const nextHost = seats.find((s) => s.type === 'human');
    return {
      ...state,
      seats,
      hostId: state.hostId === actorId ? (nextHost?.userId || state.hostId) : state.hostId,
      lastText: 'Oyuncu ayrıldı, yeri bota kaldı.',
      version: state.version + 1,
    };
  }

  if (action.type === 'hurry') {
    if (state.phase !== 'playing' || !state.indicator) return state;
    if ((state.turnDeadline || 0) - Date.now() > 500) throw new Error('Süre dolmadı.');
    return rushTurn(state);
  }

  /* ─── Oyun aksiyonları ─── */

  if (state.phase !== 'playing' || !state.indicator) throw new Error('Oyun başlamadı.');

  const seat = state.seats.findIndex((s) => s.userId === actorId);
  if (seat < 0) throw new Error('Bu masada yerin yok.');

  // Bot adına da hareket edebilir (runBot için)
  const acting = (action.type === 'discard' || action.type === 'drawPile' || action.type === 'takeDiscard' || action.type === 'returnDiscard' || action.type === 'open' || action.type === 'attach')
    ? (state.seats[state.turn].type === 'bot' ? state.turn : seat)
    : seat;

  if (acting !== state.turn) throw new Error('Sıra sende değil.');

  /* drawPile */
  if (action.type === 'drawPile') {
    if (state.mustDiscard) throw new Error('Önce taş at.');
    if (!state.pile.length) return finishHand(state, null);
    const [tile, ...pile] = state.pile;
    const hands = cloneHands(state.hands);
    hands[acting] = [...hands[acting], tile];
    return {
      ...state, pile, hands,
      mustDiscard: true, drewFromDiscard: false, lastDrawnId: tile.id,
      turnDeadline: deadlineFor(state.seats[acting]),
      lastText: `${state.seats[acting].name} desteden çekti. Şimdi bir taş at.`,
      version: state.version + 1,
    };
  }

  /* takeDiscard */
  if (action.type === 'takeDiscard') {
    if (state.mustDiscard) throw new Error('Önce taş at.');
    if (state.opened[acting]) throw new Error('Açtıktan sonra atılan taş alınmaz.');
    const top = state.discard[state.discard.length - 1];
    if (!top) throw new Error('Atılan taş yok.');
    const trial = [...state.hands[acting], top];
    const series = findAutoMelds(trial, state.indicator, 'series');
    const pairs = findAutoMelds(trial, state.indicator, 'pairs');
    const uses = (groups: Tile[][]) => groups.some((g) => g.some((t) => t.id === top.id));
    if (
      !(canOpen(series, state.indicator, 'series') && uses(series)) &&
      !(canOpen(pairs, state.indicator, 'pairs') && uses(pairs))
    ) {
      throw new Error('Bu taşla açılamaz. Desteden çek.');
    }
    const hands = cloneHands(state.hands);
    hands[acting] = trial;
    return {
      ...state,
      discard: state.discard.slice(0, -1),
      hands, mustDiscard: true, drewFromDiscard: true, lastDrawnId: top.id,
      turnDeadline: deadlineFor(state.seats[acting]),
      lastText: `${state.seats[acting].name} atılan taşı aldı. Bu taşla açmalısın.`,
      version: state.version + 1,
    };
  }

  if (action.type === 'returnDiscard') {
    if (!state.drewFromDiscard || state.opened[acting]) throw new Error('Geri bırakılacak taş yok.');
    const back = releaseTakenDiscard(state);
    return { ...back, turnDeadline: deadlineFor(state.seats[acting]) };
  }

  /* open */
  if (action.type === 'open') {
    if (!state.mustDiscard) throw new Error('Önce taş çek.');
    if (state.opened[acting]) throw new Error('Zaten açtın.');
    const indicator = state.indicator;
    const mode = action.groups[0]?.length === 2 ? 'pairs' : 'series';
    if (!canOpen(action.groups, indicator, mode)) {
      throw new Error(mode === 'pairs' ? 'En az 5 çift gerekir.' : 'Açmak için 101 puan lazım.');
    }
    const ids = action.groups.flat().map((t) => t.id);
    if (new Set(ids).size !== ids.length) throw new Error('Aynı taş iki kez kullanılmış.');
    if (ids.some((id) => !state.hands[acting].some((t) => t.id === id))) throw new Error('Taş elinde değil.');
    if (mode === 'series' && action.groups.some((group) => group.length < 3)) {
      throw new Error('Seri açılışta çift olmaz.');
    }
    if (state.drewFromDiscard && state.lastDrawnId && !ids.includes(state.lastDrawnId)) {
      throw new Error('Aldığın taşı açılışa katmalısın.');
    }
    const hands = cloneHands(state.hands);
    hands[acting] = hands[acting].filter((t) => !ids.includes(t.id));
    const table = state.table.map((row) => [...row]);
    table[acting] = action.groups.map((tiles, i) => ({
      id: `m${acting}-${state.version}-${i}`,
      type: classifyMeld(tiles, indicator) || (mode === 'pairs' ? 'pair' : 'run'),
      tiles,
    } as Meld));
    const opened = [...state.opened]; opened[acting] = true;
    const openMode = [...state.openMode]; openMode[acting] = mode;
    const pts = mode === 'pairs' ? action.groups.length * 20 : groupsPoints(action.groups, indicator);
    const lastText = mode === 'pairs'
      ? `${state.seats[acting].name} ${action.groups.length} çift ile açtı!`
      : `${state.seats[acting].name} ${pts} puan ile açtı!`;
    if (!hands[acting].length) throw new Error('Atacak bir taş kalmalı. Son taşı yere atarak bitirilir.');
    const openedState = { ...state, hands, table, opened, openMode, lastText, version: state.version + 1 };
    return openedState;
  }

  /* attach */
  if (action.type === 'attach') {
    if (!state.opened[acting]) throw new Error('Önce elini aç.');
    if (!state.mustDiscard) throw new Error('Önce taş çek.');
    const indicator = state.indicator;
    if (state.openMode[acting] === 'pairs' && state.table[action.meldOwner]?.find((m) => m.id === action.meldId)?.type !== 'pair') {
      throw new Error('Çift açtıysan yalnız çifte işlersin.');
    }
    if (state.openMode[acting] === 'series' && state.table[action.meldOwner]?.find((m) => m.id === action.meldId)?.type === 'pair') {
      throw new Error('Seri açtıysan çifte işleyemezsin.');
    }
    const pulled = take(state.hands[acting], action.tileId);
    if (!pulled) throw new Error('Taş elinde değil.');
    const table = state.table.map((row) => row.map((m) => ({ ...m, tiles: [...m.tiles] })));
    const meld = table[action.meldOwner]?.find((m) => m.id === action.meldId);
    if (!meld) throw new Error('Per bulunamadı.');
    const right = [...meld.tiles, pulled.tile];
    const left = [pulled.tile, ...meld.tiles];
    const prefer = meld.type === 'pair' ? 'pair' : meld.type === 'set' ? 'set' : 'run';
    const options = action.edge === 'left' ? [left] : action.edge === 'right' ? [right] : [right, left];
    const nextTiles = options.find((tiles) => isValidMeld(tiles, indicator, prefer));
    const hands = cloneHands(state.hands);
    if (nextTiles) {
      if (!pulled.next.length) throw new Error('Son taşı atarak bitir.');
      meld.tiles = nextTiles;
      hands[acting] = pulled.next;
      return { ...state, hands, table, lastText: `${state.seats[acting].name} işledi.`, version: state.version + 1 };
    }
    const swapped = swapWildInMeld(meld, pulled.tile, indicator);
    if (!swapped) throw new Error('Bu taşa işlemez.');
    meld.tiles = swapped.tiles;
    hands[acting] = [...pulled.next, swapped.wild];
    return { ...state, hands, table, lastText: `${state.seats[acting].name} okeyi aldı.`, version: state.version + 1 };
  }

  /* autoAttach */
  if (action.type === 'autoAttach') {
    let next = state;
    let moved = 0;
    for (let i = 0; i < 30; i++) {
      const hit = findAttach(next, acting);
      if (!hit) break;
      next = applyAction(next, hit, actorId);
      moved++;
    }
    if (!moved) throw new Error('İşlenecek taş yok.');
    return next;
  }

  /* discard */
  if (action.type === 'discard') {
    if (!state.mustDiscard) throw new Error('Önce taş çek.');
    const pulled = take(state.hands[acting], action.tileId);
    if (!pulled) throw new Error('Taş elinde değil.');
    if (state.drewFromDiscard && !state.opened[acting]) {
      throw new Error('Aldığın taşla açman gerekiyor.');
    }
    const hands = cloneHands(state.hands);
    hands[acting] = pulled.next;
    const discard = [...state.discard, pulled.tile];
    const lastText = `${state.seats[acting].name} ${labelTile(pulled.tile, state.indicator)} attı.`;
    if (!hands[acting].length) {
      const okeyOut = isWild(pulled.tile, okeyFace(state.indicator));
      return finishHand({ ...state, hands, discard, lastText }, acting, okeyOut);
    }
    const nextSeat = (acting + 3) % 4;
    return {
      ...state, hands, discard,
      turn: nextSeat, mustDiscard: false, drewFromDiscard: false, lastDrawnId: null,
      turnDeadline: deadlineFor(state.seats[nextSeat]),
      lastText, version: state.version + 1,
    };
  }

  return state;
}

function finishHand(state: OkeyPlusState, winner: number | null, okeyOut = false): OkeyPlusState {
  const okey = state.indicator ? okeyFace(state.indicator) : { color: 'yellow' as const, n: 1 };
  const add = [0, 0, 0, 0];
  const mult = winner !== null && (okeyOut || state.openMode[winner] === 'pairs') ? 2 : 1;
  const rest = (i: number) => {
    const sum = state.hands[i].reduce((s, t) => s + tileValue(t, okey), 0);
    return state.openMode[i] === 'pairs' ? sum * 2 : sum;
  };

  if (winner !== null) {
    add[winner] = -101 * mult;
    for (let i = 0; i < 4; i++) {
      if (i === winner) continue;
      add[i] = (state.opened[i] ? rest(i) : 202) * mult;
    }
  } else if (state.opened.some(Boolean)) {
    for (let i = 0; i < 4; i++) add[i] = state.opened[i] ? rest(i) : 202;
  }

  const totals = state.totals.map((n, i) => n + add[i]);
  const line = add.map((n, i) => `${state.seats[i].name} ${n > 0 ? '+' : ''}${n}`).join(' · ');
  const how = winner === null
    ? ''
    : okeyOut ? ' Okey atarak bitti, puanlar 2 kat.' : state.openMode[winner] === 'pairs' ? ' Çiftle bitti, puanlar 2 kat.' : '';
  return {
    ...state, phase: 'finished', totals, lastDrawnId: null, mustDiscard: false,
    lastText: winner !== null
      ? `${state.seats[winner].name} bitirdi.${how} ${line}`
      : `Istaka bitti. ${line}`,
    version: state.version + 1,
  };
}

export function labelTile(tile: Tile, indicator: Tile | null): string {
  if (!indicator) return 'taş';
  const okey = okeyFace(indicator);
  if (isWild(tile, okey)) return 'OKEY';
  if (tile.fake) return 'Sahte Okey';
  const colorTR: Record<string, string> = { yellow: 'Sarı', red: 'Kırmızı', black: 'Siyah', blue: 'Mavi' };
  return `${colorTR[tile.color]} ${tile.n}`;
}

export function seatOf(state: OkeyPlusState, userId: string): number {
  return state.seats.findIndex((s) => s.userId === userId);
}

export function publicView(state: OkeyPlusState, userId: string): OkeyPlusState {
  const mine = seatOf(state, userId);
  return {
    ...state,
    hands: state.hands.map((hand, i) => {
      if (i === mine) return hand;
      return hand.map((t) => ({ ...t, n: 0, id: t.id, fake: false }));
    }),
    pile: state.pile.map((t, i) => ({ ...t, id: `p${i}`, n: 0, fake: false, color: 'black' as const })),
  };
}

export function autoOpenGroups(state: OkeyPlusState, seat: number, prefer?: 'series' | 'pairs') {
  if (!state.indicator) return { mode: 'series' as const, groups: [] as Tile[][] };
  if (prefer === 'pairs') return { mode: 'pairs' as const, groups: findAutoMelds(state.hands[seat], state.indicator, 'pairs') };
  if (prefer === 'series') return { mode: 'series' as const, groups: findAutoMelds(state.hands[seat], state.indicator, 'series') };
  const series = findAutoMelds(state.hands[seat], state.indicator, 'series');
  if (canOpen(series, state.indicator, 'series')) return { mode: 'series' as const, groups: series };
  const pairs = findAutoMelds(state.hands[seat], state.indicator, 'pairs');
  if (canOpen(pairs, state.indicator, 'pairs')) return { mode: 'pairs' as const, groups: pairs };
  return { mode: 'series' as const, groups: series };
}

export function matchOver(state: OkeyPlusState): boolean {
  return state.phase === 'finished' && state.handNo >= TOTAL_HANDS;
}

export function handMeldScore(state: OkeyPlusState, seat: number): number {
  if (!state.indicator) return 0;
  const series = findAutoMelds(state.hands[seat], state.indicator, 'series');
  return series.reduce((s, g) => s + meldPoints(g, state.indicator!), 0);
}

export function findAttach(state: OkeyPlusState, seat: number): Extract<OkeyPlusAction, { type: 'attach' }> | null {
  if (!state.indicator) return null;
  const actor = state.seats[seat]?.userId;
  if (!actor) return null;
  for (const tile of state.hands[seat]) {
    for (let owner = 0; owner < 4; owner++) {
      for (const meld of state.table[owner]) {
        for (const edge of ['left', 'right'] as const) {
          try {
            const after = applyAction(state, { type: 'attach', meldOwner: owner, meldId: meld.id, tileId: tile.id, edge }, actor);
            if (after.hands[seat].length < state.hands[seat].length) {
              return { type: 'attach', meldOwner: owner, meldId: meld.id, tileId: tile.id, edge };
            }
          } catch { /* sıradaki */ }
        }
      }
    }
  }
  return null;
}

export function releaseTakenDiscard(state: OkeyPlusState): OkeyPlusState {
  const seat = state.turn;
  if (!state.drewFromDiscard || !state.lastDrawnId || state.opened[seat]) return state;
  const pulled = take(state.hands[seat], state.lastDrawnId);
  if (!pulled) return state;
  const hands = cloneHands(state.hands);
  hands[seat] = pulled.next;
  return {
    ...state, hands,
    discard: [...state.discard, pulled.tile],
    mustDiscard: false, drewFromDiscard: false, lastDrawnId: null,
    lastText: `${state.seats[seat].name} atılan taşı geri bıraktı.`,
    version: state.version + 1,
  };
}

export { meldPoints, TOTAL_HANDS as HANDS };
