'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { useVoiceGlobal } from '@/providers/VoiceProvider';

interface OkeyPlusContextValue {
  showGame: boolean;
  setShowGame: (v: boolean) => void;
  toggleGame: () => void;
}

const OkeyPlusContext = createContext<OkeyPlusContextValue>({
  showGame: false,
  setShowGame: () => {},
  toggleGame: () => {},
});

export function OkeyPlusProvider({ children }: { children: React.ReactNode }) {
  const [showGame, setShowGame] = useState(false);
  const { activeRoomId } = useVoiceGlobal();
  const toggleGame = () => setShowGame((v) => !v);

  useEffect(() => {
    if (!activeRoomId) setShowGame(false);
  }, [activeRoomId]);

  return (
    <OkeyPlusContext.Provider value={{ showGame, setShowGame, toggleGame }}>
      {children}
    </OkeyPlusContext.Provider>
  );
}

export const useOkeyPlusUi = () => useContext(OkeyPlusContext);
