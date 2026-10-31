import { uniqueTileIds } from './engine';
import type { OkeyPlusState } from './types';

export interface OkeyPlusDoc {
  gameId: 'okeyplus';
  version: number;
  phase: OkeyPlusState['phase'];
  hostId: string;
  turn: number;
  handNo: number;
  lastText: string;
  payload: string;
}

export function toDoc(state: OkeyPlusState): OkeyPlusDoc {
  return {
    gameId: 'okeyplus',
    version: state.version,
    phase: state.phase,
    hostId: state.hostId,
    turn: state.turn,
    handNo: state.handNo,
    lastText: state.lastText,
    payload: JSON.stringify(state),
  };
}

export function fromDoc(data: Record<string, unknown> | undefined | null): OkeyPlusState | null {
  if (!data) return null;
  if (data.gameId !== 'okeyplus') return null;
  if (typeof data.payload === 'string') {
    try {
      return uniqueTileIds(JSON.parse(data.payload) as OkeyPlusState);
    } catch {
      return null;
    }
  }
  if (Array.isArray((data as unknown as OkeyPlusState).hands)) return data as unknown as OkeyPlusState;
  return null;
}
