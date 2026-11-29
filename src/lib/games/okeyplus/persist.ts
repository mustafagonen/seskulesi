import { fromGameDoc, toGameDoc } from '../kule101/persist';
import type { OkeyPlusState } from './types';

export function toDoc(state: OkeyPlusState) {
  return toGameDoc(state, 'okeyplus');
}

export function fromDoc(data: Record<string, unknown> | undefined | null): OkeyPlusState | null {
  return fromGameDoc(data, 'okeyplus');
}
