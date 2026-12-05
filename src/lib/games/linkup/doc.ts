import { normalizeState } from './engine';
import type { LinkupState } from './types';

/** İstemci tarafında Firestore belgesini maç durumuna çevirir (firebase-admin içermez). */
export function fromDoc(data: Record<string, unknown> | undefined | null): LinkupState | null {
  if (!data || typeof data.payload !== 'string') return null;
  try {
    return normalizeState(JSON.parse(data.payload) as LinkupState);
  } catch {
    return null;
  }
}
