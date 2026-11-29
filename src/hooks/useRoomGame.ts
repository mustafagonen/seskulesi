'use client';

import { useServerGame } from './useServerGame';

export type { RoomTable } from './useServerGame';

export function useRoomGame(roomId: string, userId: string) {
  return useServerGame('kule101', 'minigames', roomId, userId);
}
