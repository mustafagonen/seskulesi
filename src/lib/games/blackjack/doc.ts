import { normalizeState } from './engine';
import type { BJState } from './types';

/** İstemci tarafında Firestore belgesini masa durumuna çevirir (firebase-admin içermez). */
export function fromDoc(data: Record<string, unknown> | undefined | null): BJState | null {
  if (!data || typeof data.payload !== 'string') return null;
  try {
    return normalizeState(JSON.parse(data.payload) as BJState);
  } catch {
    return null;
  }
}
