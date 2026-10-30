'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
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
  const [showGame, setShowGame] = useState(false);
  const { activeRoomId } = useVoiceGlobal();
  const toggleGame = () => setShowGame((v) => !v);

  useEffect(() => {
    if (!activeRoomId) setShowGame(false);
  }, [activeRoomId]);

  return (
    <RoomGameContext.Provider value={{ showGame, setShowGame, toggleGame }}>
      {children}
    </RoomGameContext.Provider>
  );
}

export const useRoomGameUi = () => useContext(RoomGameContext);
