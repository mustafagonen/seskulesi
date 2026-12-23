'use client';

import React, { createContext, useContext, useState } from 'react';
import { useVoiceGlobal } from '@/providers/VoiceProvider';

/** Oyunlar mağazası: kapalı, mağaza ekranı ya da bir oyunun kendisi. */
export type GamesView = 'closed' | 'store' | 'okey' | 'linkup' | 'blackjack' | 'batak' | 'poker';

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
  const { activeRoomId } = useVoiceGlobal();
  const [viewState, setViewState] = useState<{ roomId: string | null; view: GamesView }>({
    roomId: null,
    view: 'closed',
  });
  const view = activeRoomId && viewState.roomId === activeRoomId ? viewState.view : 'closed';
  const setView = (nextView: GamesView) => setViewState({ roomId: activeRoomId, view: nextView });
  const toggleStore = () => setView(view === 'closed' ? 'store' : 'closed');
  const setShowGame = (v: boolean) => setView(v ? 'okey' : 'closed');
  const toggleGame = () => setView(view === 'okey' ? 'closed' : 'okey');

  return (
    <OkeyPlusContext.Provider value={{ showGame: view === 'okey', setShowGame, toggleGame, view, setView, toggleStore }}>
      {children}
    </OkeyPlusContext.Provider>
  );
}

export const useOkeyPlusUi = () => useContext(OkeyPlusContext);
