import type { Kule101State } from './types';

export type GameKey = 'kule101' | 'okeyplus';

export interface GameDoc {
  gameId: GameKey;
  version: number;
  phase: Kule101State['phase'];
  hostId: string;
  turn: number;
  handNo: number;
  lastText: string;
  payload: string;
}

export function toGameDoc(state: Kule101State, gameId: GameKey = 'kule101'): GameDoc {
  return {
    gameId,
    version: state.version,
    phase: state.phase,
    hostId: state.hostId,
    turn: state.turn,
    handNo: state.handNo,
    lastText: state.lastText,
    payload: JSON.stringify(state),
  };
}

export function fromGameDoc(
  data: Record<string, unknown> | undefined | null,
  gameId?: GameKey,
): Kule101State | null {
  if (!data) return null;
  if (gameId && data.gameId && data.gameId !== gameId) return null;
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
    result: state.result ? { ...state.result, fines: state.result.fines ?? [0, 0, 0, 0] } : null,
    discardBy: state.discardBy ?? [],
    limit: state.limit ?? 0,
    handLimit: state.handLimit || 11,
    dealId: state.dealId ?? 0,
    sheet: state.sheet ?? [],
    penalties: state.penalties ?? [0, 0, 0, 0],
    penaltyNotes: state.penaltyNotes ?? [[], [], [], []],
    freshOpen: state.freshOpen ?? [false, false, false, false],
    openPoints: state.openPoints ?? [0, 0, 0, 0],
  };
}
