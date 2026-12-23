import { normalizeState } from './engine';
import type { PokerState } from './types';

/** Firestore belgesini masa durumuna çevirir (firebase-admin içermez, istemcide de kullanılır). */
export function fromDoc(data: Record<string, unknown> | undefined | null): PokerState | null {
  if (!data || typeof data.payload !== 'string') return null;
  try {
    return normalizeState(JSON.parse(data.payload) as PokerState);
  } catch {
    return null;
  }
}

export function toDoc(state: PokerState) {
  return { gameId: 'poker', version: state.version, phase: state.phase, hostId: state.hostId, payload: JSON.stringify(state) };
}
