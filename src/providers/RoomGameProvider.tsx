'use client';

import React, { createContext, useContext, useState } from 'react';
import { useVoiceGlobal } from '@/providers/VoiceProvider';

interface RoomGameContextValue {
  showGame: boolean;
  setShowGame: (v: boolean) => void;
  toggleGame: () => void;
}

const RoomGameContext = createContext<RoomGameContextValue>({
  showGame: false,
  setShowGame: () => {},
  toggleGame: () => {},
});

export function RoomGameProvider({ children }: { children: React.ReactNode }) {
  const { activeRoomId } = useVoiceGlobal();
  const [gameState, setGameState] = useState<{ roomId: string | null; showGame: boolean }>({
    roomId: null,
    showGame: false,
  });
  const showGame = !!activeRoomId && gameState.roomId === activeRoomId && gameState.showGame;
  const setShowGame = (next: boolean) => setGameState({ roomId: activeRoomId, showGame: next });
  const toggleGame = () => setShowGame(!showGame);

  return (
    <RoomGameContext.Provider value={{ showGame, setShowGame, toggleGame }}>
      {children}
    </RoomGameContext.Provider>
  );
}

export const useRoomGameUi = () => useContext(RoomGameContext);
