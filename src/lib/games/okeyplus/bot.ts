import { applyAction, autoOpenGroups, findAttach, releaseTakenDiscard } from './engine';
import { canOpen, findAutoMelds } from './melds';
import { isWild, okeyFace, tileFace, tileValue } from './tiles';
import type { OkeyPlusAction, OkeyPlusState } from './types';

export function botAction(state: OkeyPlusState): OkeyPlusAction | null {
  if (state.phase !== 'playing' || !state.indicator) return null;
  const seat = state.turn;
  if (state.seats[seat]?.type !== 'bot') return null;

  if (!state.mustDiscard) {
    const top = state.discard[state.discard.length - 1];
    if (top && !state.opened[seat]) {
      const trial = [...state.hands[seat], top];
      const series = findAutoMelds(trial, state.indicator, 'series');
      const pairs = findAutoMelds(trial, state.indicator, 'pairs');
      const uses = (groups: typeof series) => groups.some((g) => g.some((t) => t.id === top.id));
      if (
        (canOpen(series, state.indicator, 'series') && uses(series)) ||
        (canOpen(pairs, state.indicator, 'pairs') && uses(pairs))
      ) {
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
  return throwId ? { type: 'discard', tileId: throwId } : null;
}

export function playBotTurn(state: OkeyPlusState): OkeyPlusState {
  let next = state;
  const seat = state.turn;
  for (let step = 0; step < 24; step++) {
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
  if (next.phase === 'playing' && next.turn === seat) return forceDiscard(next);
  return next;
}

function forceDiscard(state: OkeyPlusState): OkeyPlusState {
  if (state.phase !== 'playing') return state;
  const actor = state.seats[state.turn];
  if (!actor || actor.type !== 'bot') return state;

  if (state.drewFromDiscard && !state.opened[state.turn]) {
    const back = releaseTakenDiscard(state);
    if (back.version !== state.version) return back;
  }

  if (!state.mustDiscard) {
    try { return applyAction(state, { type: 'drawPile' }, actor.userId); }
    catch { return state; }
  }

  const hand = state.hands[state.turn];
  const prefer = pickDiscard(state, state.turn) || hand[hand.length - 1]?.id;
  if (!prefer) return state;

  try { return applyAction(state, { type: 'discard', tileId: prefer }, actor.userId); }
  catch {
    for (const tile of hand) {
      try { return applyAction(state, { type: 'discard', tileId: tile.id }, actor.userId); }
      catch { /* sıradaki */ }
    }
    return state;
  }
}

function pickDiscard(state: OkeyPlusState, seat: number): string | null {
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
    if (isWild(tile, okey) || tile.fake) continue; // okeyi atma
    const face = tileFace(tile, okey);
    const mates = hand.filter((t) => t.id !== tile.id && tileFace(t, okey).n === face.n).length;
    const score = tileValue(tile, okey) - mates * 4;
    if (score > worstScore) { worst = tile; worstScore = score; }
  }

  return (worst || hand[hand.length - 1])?.id || null;
}
