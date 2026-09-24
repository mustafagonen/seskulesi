'use client';

import React, { createContext, useContext, useState } from 'react';

interface RoomChatContextValue {
  showChat: boolean;
  setShowChat: (v: boolean) => void;
  toggleChat: () => void;
}

const RoomChatContext = createContext<RoomChatContextValue>({
  showChat: true,
  setShowChat: () => {},
  toggleChat: () => {},
});

/**
 * Oda sohbet panelinin açık/kapalı durumu. Oda sekme şeridindeki (üst bar)
 * sohbet düğmesi ile oda sayfasının kendisi bu durumu paylaşır.
 */
export function RoomChatProvider({ children }: { children: React.ReactNode }) {
  const [showChat, setShowChat] = useState(true);
  const toggleChat = () => setShowChat(v => !v);
  return (
    <RoomChatContext.Provider value={{ showChat, setShowChat, toggleChat }}>
      {children}
    </RoomChatContext.Provider>
  );
}

export const useRoomChat = () => useContext(RoomChatContext);
