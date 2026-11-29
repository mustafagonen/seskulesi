'use client';

import { useEffect } from 'react';
import { notePlay } from '@/lib/history/record';
import { useServerGame } from './useServerGame';

export type { RoomTable as OkeyTable } from './useServerGame';

/** Okey Plus masaları: durum sunucuda tutulur, eller ve yer herkese gizlidir. */
export function useOkeyPlusGame(roomId: string, userId: string) {
  const game = useServerGame('okeyplus', 'okeytables', roomId, userId);
  const { tables } = game;

  // Oynanan masaları geçmişe işle
  useEffect(() => {
    for (const row of tables) {
      if (row.state.phase === 'lobby') continue;
      const humans = row.state.seats.filter((s) => s.type === 'human');
      const host = row.state.seats.find((s) => s.userId === row.state.hostId);
      notePlay({
        roomId,
        tableId: row.id,
        phase: row.state.phase,
        hostName: host?.name || humans[0]?.name || 'Masa',
        players: humans.map((s) => ({ userId: s.userId, name: s.name })),
      }).catch(() => {});
    }
  }, [roomId, tables]);

  return game;
}
