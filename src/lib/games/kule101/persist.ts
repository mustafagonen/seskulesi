import type { Kule101State } from './types';

export interface GameDoc {
  gameId: 'kule101';
  version: number;
  phase: Kule101State['phase'];
  hostId: string;
  turn: number;
  handNo: number;
  lastText: string;
  payload: string;
}

export function toGameDoc(state: Kule101State): GameDoc {
  return {
    gameId: 'kule101',
    version: state.version,
    phase: state.phase,
    hostId: state.hostId,
    turn: state.turn,
    handNo: state.handNo,
    lastText: state.lastText,
    payload: JSON.stringify(state),
  };
}

export function fromGameDoc(data: Record<string, unknown> | undefined | null): Kule101State | null {
  if (!data) return null;
  if (typeof data.payload === 'string') {
    try {
      return normalize(JSON.parse(data.payload) as Kule101State);
    } catch {
      return null;
    }
  }
  if (Array.isArray(data.hands)) return normalize(data as unknown as Kule101State);
  return null;
}

/** Eski kayıtlarda olmayan alanları tamamlar. */
function normalize(state: Kule101State): Kule101State {
  return {
    ...state,
    missed: state.missed ?? [0, 0, 0, 0],
    result: state.result ?? null,
  };
}
