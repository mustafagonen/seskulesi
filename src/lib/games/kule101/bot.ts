import { applyAction, autoOpenGroups, findAttach, releaseTakenDiscard } from './engine';
import { canOpen, findAutoMelds } from './melds';
import { isWild, okeyFace, tileFace, tileValue } from './tiles';
import type { Kule101Action, Kule101State } from './types';

export function botAction(state: Kule101State): Kule101Action | null {
  if (state.phase !== 'playing' || !state.indicator) return null;
  const seat = state.turn;
  if (state.seats[seat]?.type !== 'bot') return null;

  if (!state.mustDiscard) {
    const top = state.discard[state.discard.length - 1];
    if (top && !state.opened[seat]) {
      const trial = [...state.hands[seat], top];
      const series = findAutoMelds(trial, state.indicator, 'series');
      const pairs = findAutoMelds(trial, state.indicator, 'pairs');
      const usable = (groups: typeof series) => groups.some((g) => g.some((t) => t.id === top.id));
      if ((canOpen(series, state.indicator, 'series') && usable(series))
        || (canOpen(pairs, state.indicator, 'pairs') && usable(pairs))) {
        return { type: 'takeDiscard' };
      }
    }
    if (state.pile.length) return { type: 'drawPile' };
    return null;
  }

  if (!state.opened[seat]) {
    const plan = autoOpenGroups(state, seat);
    const needs = state.drewFromDiscard ? state.lastDrawnId : null;
    const covers = !needs || plan.groups.some((g) => g.some((t) => t.id === needs));
    if (covers && canOpen(plan.groups, state.indicator, plan.mode)) {
      return { type: 'open', groups: plan.groups };
    }
  } else {
    const attach = findAttach(state, seat);
    if (attach) return attach;
  }

  const throwId = pickDiscard(state, seat);
  if (!throwId) return null;
  return { type: 'discard', tileId: throwId };
}

export function playBotTurn(state: Kule101State): Kule101State {
  let next = state;
  const seat = state.turn;
  for (let step = 0; step < 12; step++) {
    if (next.phase !== 'playing' || next.turn !== seat) return next;
    const actor = next.seats[next.turn];
    if (!actor || actor.type !== 'bot') return next;
    const action = botAction(next);
    if (!action) {
      const forced = forceDiscard(next);
      if (forced.version === next.version || forced.turn !== seat || forced.phase !== 'playing') return forced;
      next = forced;
      continue;
    }
    try {
      const after = applyAction(next, action, actor.userId);
      if (after.version === next.version) return next;
      next = after;
    } catch {
      const forced = forceDiscard(next);
      if (forced.version === next.version || forced.turn !== seat || forced.phase !== 'playing') return forced;
      next = forced;
    }
  }
  return next;
}

function forceDiscard(state: Kule101State): Kule101State {
  if (state.phase !== 'playing') return state;
  const actor = state.seats[state.turn];
  if (!actor || actor.type !== 'bot') return state;
  if (state.drewFromDiscard && !state.opened[state.turn]) {
    const back = releaseTakenDiscard(state);
    if (back.version !== state.version) return back;
  }
  if (!state.mustDiscard) {
    try {
      return applyAction(state, { type: 'drawPile' }, actor.userId);
    } catch {
      return state;
    }
  }
  const hand = state.hands[state.turn];
  const prefer = pickDiscard(state, state.turn) || hand[hand.length - 1]?.id;
  if (!prefer) return state;
  try {
    return applyAction(state, { type: 'discard', tileId: prefer }, actor.userId);
  } catch {
    for (const tile of hand) {
      try {
        return applyAction(state, { type: 'discard', tileId: tile.id }, actor.userId);
      } catch {
        /* sıradaki taş */
      }
    }
    return state;
  }
}

function pickDiscard(state: Kule101State, seat: number) {
  const indicator = state.indicator!;
  const okey = okeyFace(indicator);
  const hand = state.hands[seat];
  const groups = findAutoMelds(hand, indicator, 'series');
  const kept = new Set(groups.flat().map((t) => t.id));
  const rest = hand.filter((t) => !kept.has(t.id));
  const pool = rest.length ? rest : hand;
  let worst = pool[0];
  let worstScore = -1;
  for (const tile of pool) {
    if (isWild(tile, okey) || tile.fake) continue;
    const face = tileFace(tile, okey);
    const mates = hand.filter((t) => t.id !== tile.id && tileFace(t, okey).n === face.n).length;
    const score = tileValue(tile, okey) - mates * 4;
    if (score > worstScore) {
      worst = tile;
      worstScore = score;
    }
  }
  return (worst || hand[hand.length - 1])?.id || null;
}

export const BOT_TURN_MS = 2000;

export function botThinks(_state: Kule101State) {
  return BOT_TURN_MS;
}
