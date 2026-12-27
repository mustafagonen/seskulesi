'use client';

import { useServerGame } from './useServerGame';

export type { RoomTable as OkeyTable } from './useServerGame';

/** Okey Plus masaları: durum sunucuda tutulur, eller ve yer herkese gizlidir. */
export function useOkeyPlusGame(roomId: string, userId: string) {
  return useServerGame('okeyplus', roomId, userId);
}
