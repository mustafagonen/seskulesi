import { normalizeState } from './engine';
import type { BatakState } from './types';

/** Firestore belgesini masa durumuna çevirir (firebase-admin içermez, istemcide de kullanılır). */
export function fromDoc(data: Record<string, unknown> | undefined | null): BatakState | null {
  if (!data || typeof data.payload !== 'string') return null;
  try {
    return normalizeState(JSON.parse(data.payload) as BatakState);
  } catch {
    return null;
  }
}

export function toDoc(state: BatakState) {
  return { gameId: 'batak', version: state.version, phase: state.phase, hostId: state.hostId, payload: JSON.stringify(state) };
}
