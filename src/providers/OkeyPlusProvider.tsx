'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { useVoiceGlobal } from '@/providers/VoiceProvider';

/** Oyunlar mağazası: kapalı, mağaza ekranı ya da bir oyunun kendisi. */
export type GamesView = 'closed' | 'store' | 'okey' | 'linkup';

interface OkeyPlusContextValue {
  /** 101Kule masası açık mı (eski API). */
  showGame: boolean;
  setShowGame: (v: boolean) => void;
  toggleGame: () => void;
  view: GamesView;
  setView: (v: GamesView) => void;
  toggleStore: () => void;
}

const OkeyPlusContext = createContext<OkeyPlusContextValue>({
  showGame: false,
  setShowGame: () => {},
  toggleGame: () => {},
  view: 'closed',
  setView: () => {},
  toggleStore: () => {},
});

export function OkeyPlusProvider({ children }: { children: React.ReactNode }) {
  const [view, setView] = useState<GamesView>('closed');
  const { activeRoomId } = useVoiceGlobal();
  const toggleStore = () => setView((v) => (v === 'closed' ? 'store' : 'closed'));
  const setShowGame = (v: boolean) => setView(v ? 'okey' : 'closed');
  const toggleGame = () => setView((v) => (v === 'okey' ? 'closed' : 'okey'));

  useEffect(() => {
    if (!activeRoomId) setView('closed');
  }, [activeRoomId]);

  return (
    <OkeyPlusContext.Provider value={{ showGame: view === 'okey', setShowGame, toggleGame, view, setView, toggleStore }}>
      {children}
    </OkeyPlusContext.Provider>
  );
}

export const useOkeyPlusUi = () => useContext(OkeyPlusContext);
