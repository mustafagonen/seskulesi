import {
  applyAction,
  attachTargets,
  islekTile,
  matchOver,
  autoMeldGroups,
  autoOpenGroups,
  canTakeDiscard,
  findAttach,
  findSwap,
  heldTakenTile,
  MISSED_LIMIT,
  releaseTakenDiscard,
  BOT_TURN_MS,
} from './engine';
import { canOpen, solveHand, solvePairs } from './melds';
import { COLORS, isWild, okeyFace, tileFace, tileValue, type Tile } from './tiles';
import type { Kule101Action, Kule101State } from './types';

/* ------------------------------------------------------------------ */
/* El değerlendirme                                                     */
/* ------------------------------------------------------------------ */

/** İki taş birbirine "yakın" mı? Per potansiyeli puanı (0..1). */
function closeness(a: { color: string; n: number }, b: { color: string; n: number }) {
  if (a.n === b.n && a.color !== b.color) return 1;
  if (a.color !== b.color) return 0;
  const d = Math.abs(a.n - b.n);
  if (d === 1) return 1;
  if (d === 2) return 0.6;
  return 0;
}

function evaluate(hand: Tile[], indicator: Tile, opened: boolean) {
  const okey = okeyFace(indicator);
  const sol = solveHand(hand, indicator);
  const points = sol?.points ?? 0;
  const used = sol?.used ?? 0;
  const inMeld = new Set((sol?.groups ?? []).flat().map((t) => t.id));
  const left = hand.filter((t) => !inMeld.has(t.id) && !isWild(t, okey));
  const faces = left.map((t) => tileFace(t, okey));
  let potential = 0;
  for (let i = 0; i < faces.length; i++) {
    let best = 0;
    for (let j = 0; j < faces.length; j++) {
      if (i !== j) best = Math.max(best, closeness(faces[i], faces[j]));
    }
    potential += best;
  }
  const dead = left.reduce((s, t) => s + tileValue(t, okey), 0);
  let value = 8 * used + 2.2 * potential - 0.12 * dead;
  value += opened ? 0.04 * points : 0.3 * Math.min(points, 110);
  if (!opened) {
    const pairs = solvePairs(hand, indicator).length;
    value += 3.5 * Math.max(0, pairs - 2);
  }
  return value;
}

function pickDiscard(state: Kule101State, seat: number): string | null {
  const indicator = state.indicator!;
  const okey = okeyFace(indicator);
  const hand = state.hands[seat];
  if (!hand.length) return null;
  if (hand.length === 1) return hand[0].id;
  const nextSeat = (seat + 3) % 4;
  const nextOpened = state.opened[nextSeat];
  let best = hand[hand.length - 1];
  let bestScore = -Infinity;
  for (const tile of hand) {
    if (state.drewFromDiscard && tile.id === state.lastDrawnId) continue;
    const rest = hand.filter((t) => t.id !== tile.id);
    let score = evaluate(rest, indicator, state.opened[seat]);
    if (isWild(tile, okey)) score -= 220;
    else if (islekTile(state, tile)) score -= 90;
    if (nextOpened && attachTargets({ ...state, opened: state.opened.map((o, i) => (i === nextSeat ? true : o)) }, nextSeat, tile).length) {
      score -= 9;
    }
    // Aynı taşın yerde zaten atılmış olması güvenli sayılır
    if (state.discard.some((d) => d.color === tile.color && d.n === tile.n && !tile.fake)) score += 1.5;
    if (score > bestScore) {
      bestScore = score;
      best = tile;
    }
  }
  return best.id;
}

/* ------------------------------------------------------------------ */
/* Bir turu baştan sona oynama                                          */
/* ------------------------------------------------------------------ */

function step(state: Kule101State, action: Kule101Action): Kule101State | null {
  const actor = state.seats[state.turn];
  try {
    const after = applyAction(state, action, actor.userId);
    return after.version === state.version ? null : after;
  } catch {
    return null;
  }
}

export function botAction(state: Kule101State): Kule101Action | null {
  if (state.phase !== 'playing' || !state.indicator) return null;
  const seat = state.turn;
  const indicator = state.indicator;

  if (!state.mustDiscard) {
    if (state.discard.length && canTakeDiscard(state, seat)) {
      // Açılmamışsa açmak için al; açıksa işe yarıyorsa al
      return { type: 'takeDiscard' };
    }
    return { type: 'drawPile' };
  }

  if (!state.opened[seat]) {
    const forced = state.drewFromDiscard && state.lastDrawnId;
    const hand = state.hands[seat];
    const tile = forced ? hand.find((t) => t.id === forced) : undefined;
    const series = autoOpenGroups(state, seat, 'series');
    const pairs = autoOpenGroups(state, seat, 'pairs');
    const covers = (groups: Tile[][]) => !tile || groups.some((g) => g.some((t) => t.id === tile.id));
    const okSeries = canOpen(series.groups, indicator, 'series') && covers(series.groups);
    const okPairs = canOpen(pairs.groups, indicator, 'pairs') && covers(pairs.groups);
    if (okSeries) return { type: 'open', groups: series.groups };
    if (okPairs) return { type: 'open', groups: pairs.groups };
  } else {
    // Yerden alınan taş elde durdukça önce onu kullan: işle, yeni perde kullan ya da okeyle değiştir.
    const held = heldTakenTile(state, seat);
    const attach = findAttach(state, seat);
    if (held && attach) return attach;
    const melds = autoMeldGroups(state, seat);
    if (held && melds.length) return { type: 'meld', groups: melds };
    const swap = findSwap(state, seat);
    if (swap) return swap;
    if (attach) return attach;
    if (melds.length) return { type: 'meld', groups: melds };
  }

  const id = pickDiscard(state, seat);
  return id ? { type: 'discard', tileId: id } : null;
}

/** Sırası gelen botun (ya da otomatik oynayan oyuncunun) tüm turunu oynar. */
export function playBotTurn(state: Kule101State): Kule101State {
  const seat = state.turn;
  let cur = state;
  for (let i = 0; i < 60; i++) {
    if (cur.phase !== 'playing' || cur.turn !== seat) return cur;
    const action = botAction(cur);
    if (!action) break;
    const next = step(cur, action);
    if (!next) {
      cur = forceTurn(cur);
      break;
    }
    cur = next;
  }
  if (cur.phase === 'playing' && cur.turn === seat) return forceTurn(cur);
  return cur;
}

/** Her şey başarısız olursa turu yine de bitirir: çek, gerekirse geri bırak, at. */
function forceTurn(state: Kule101State): Kule101State {
  let cur = state;
  const seat = state.turn;
  const holding = cur.hands[seat].some((t) => t.id === cur.lastDrawnId);
  // Elde yalnız alınan taş kaldıysa geri bırakılmaz (el boşalırdı); atılıp el biter.
  if (cur.drewFromDiscard && holding && cur.hands[seat].length > 1) {
    const opened = cur.opened[seat];
    const back = releaseTakenDiscard(cur);
    if (back.version !== cur.version) {
      cur = back;
      if (!opened) {
        const penalties = [...(cur.penalties ?? [0, 0, 0, 0])];
        penalties[seat] += 101;
        const penaltyNotes = [0, 1, 2, 3].map((i) => [...(cur.penaltyNotes?.[i] ?? [])]);
        penaltyNotes[seat].push('Yanlış el açtı');
        cur = { ...cur, penalties, penaltyNotes, lastText: `${state.seats[seat].name} açamadı. +101.` };
      }
    }
  }
  if (!cur.mustDiscard) {
    const drawn = step(cur, { type: 'drawPile' });
    if (!drawn) return cur;
    cur = drawn;
    if (cur.phase !== 'playing') return cur;
  }
  const order = [...cur.hands[seat]];
  const prefer = pickDiscard(cur, seat);
  if (prefer) order.sort((a, b) => (a.id === prefer ? -1 : b.id === prefer ? 1 : 0));
  for (const tile of order) {
    const done = step(cur, { type: 'discard', tileId: tile.id });
    if (done) return done;
  }
  return cur;
}

/* ------------------------------------------------------------------ */
/* Süre / otomatik oynatma                                              */
/* ------------------------------------------------------------------ */

/**
 * Süresi dolan insan oyuncunun yerine hamle: yerden çek, en işe yaramaz taşı at.
 * İki kez üst üste kaçırırsa koltuk "otomatik" olur ve bot oynar.
 */
function timeoutTurn(state: Kule101State): Kule101State {
  const seat = state.turn;
  // Hamleler oyuncunun kimliğiyle yapıldığı için sayaç, hamleden SONRA yazılır.
  const played = forceTurn(state);
  if (played.version === state.version) return state;
  const count = (state.missed[seat] ?? 0) + 1;
  const auto = count >= MISSED_LIMIT;
  const missed = played.missed.map((m, i) => (i === seat ? count : m));
  const seats = played.seats.map((s, i) => (i === seat ? { ...s, auto: s.auto || auto } : s));
  return {
    ...played,
    missed,
    seats,
    lastText: auto ? `${state.seats[seat].name} yerine bot oynuyor.` : played.lastText,
  };
}

/** Sunucunun çağırdığı saat tıkı: süre dolmuşsa sıradakinin yerine oynar. */
export function tick(state: Kule101State, now = Date.now()): Kule101State {
  if (state.phase !== 'playing' || !state.indicator) return state;
  if (state.turnDeadline - now > 300) return state;
  const seat = state.seats[state.turn];
  if (!seat) return state;
  // Bot elini kendisi açabilir. İnsan oyuncunun eli, süre dolsa da açılmaz; yalnız taş çekilip atılır.
  if (seat.type === 'bot') return playBotTurn(state);
  return timeoutTurn(state);
}

const LOBBY_IDLE_MS = 15 * 60_000;
/** El arası bekleme; maç bittiyse skor tablosu daha uzun kalır (yeni oyun başlatılabilsin). */
const FINISHED_IDLE_MS = 25_000;
const MATCH_OVER_IDLE_MS = 90_000;
const LATE_MS = 20_000;
const MAX_CATCHUP = 40;

/**
 * Kimse masayı izlemese de süre dolunca taş çekilip sıra geçer.
 * El biter, maç biter ya da masa terk edilirse kayıt kalkar.
 */
export function settle(state: Kule101State, now: number, updatedAt: number, maxSteps = 4): Kule101State | 'drop' | 'keep' {
  const human = state.seats.some((s) => s.type === 'human');
  if (state.phase === 'lobby') {
    if (!human || now - updatedAt > LOBBY_IDLE_MS) return 'drop';
    return 'keep';
  }
  if (!human && state.phase !== 'playing') return 'drop';

  if (state.phase === 'finished') {
    if (now - updatedAt < (matchOver(state) ? MATCH_OVER_IDLE_MS : FINISHED_IDLE_MS)) return 'keep';
    if (!human || matchOver(state)) return 'drop';
    const actor = state.seats.find((s) => s.type === 'human')?.userId || state.hostId;
    try {
      return applyAction(state, { type: 'nextHand' }, actor);
    } catch {
      return 'drop';
    }
  }

  let cur = state;
  const abandoned = !human || now - (state.turnDeadline || updatedAt) > LATE_MS;
  for (let i = 0; i < (abandoned ? Math.min(MAX_CATCHUP, maxSteps) : 1); i++) {
    if (cur.phase !== 'playing') break;
    if (!abandoned && cur.turnDeadline - now > 300) break;
    const clock = abandoned ? Math.max(now, (cur.turnDeadline || now) + 1) : now;
    const next = tick(cur, clock);
    if (next.version === cur.version) return abandoned ? 'drop' : 'keep';
    cur = next;
    if (!abandoned) break;
  }
  if (abandoned && cur.phase !== 'playing') return 'drop';
  if (!human && cur.phase !== 'playing') return 'drop';
  if (cur.version === state.version) return 'keep';
  return cur;
}

export function botThinks() {
  return BOT_TURN_MS;
}

export { COLORS };
