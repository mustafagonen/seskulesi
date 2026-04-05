'use client';

import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { LiveKitRoom, useParticipants, useLocalParticipant, RoomAudioRenderer } from '@livekit/components-react';
import type { Participant } from 'livekit-client';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';

interface VoiceContextProps {
  activeRoomId: string | null;
  joinRoom: (roomId: string, token: string) => void;
  leaveRoom: () => void;
  participants: Participant[];
  isMuted: boolean;
  setIsMuted: (val: boolean) => void;
  isDeafened: boolean;
  setIsDeafened: (val: boolean) => void;
}

const VoiceContext = createContext<VoiceContextProps>({
  activeRoomId: null,
  joinRoom: () => {},
  leaveRoom: () => {},
  participants: [],
  isMuted: false,
  setIsMuted: () => {},
  isDeafened: false,
  setIsDeafened: () => {},
});

export function useVoiceGlobal() {
  return useContext(VoiceContext);
}

export function VoiceProvider({ children }: { children: ReactNode }) {
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [roomToken, setRoomToken] = useState<string | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [isMuted, setIsMuted] = useState(false);
  const [isDeafened, setIsDeafened] = useState(false);
  
  const { data: session } = useSession();

  const joinRoom = (roomId: string, token: string) => {
    setActiveRoomId(roomId);
    setRoomToken(token);
    setParticipants([]); // reset
  };

  const leaveRoom = () => {
    setActiveRoomId(null);
    setRoomToken(null);
    setParticipants([]);
  };

  // Prevent closing tab unconditionally while in room
  useEffect(() => {
    if (!activeRoomId) return;
    
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "Şu an odadasınız. Ayrılmak istediğinize emin misiniz?";
      return e.returnValue;
    };
    
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [activeRoomId]);

  const userSettings = (session?.user as any)?.settings;

  return (
    <VoiceContext.Provider
      value={{
        activeRoomId,
        joinRoom,
        leaveRoom,
        participants,
        isMuted,
        setIsMuted,
        isDeafened,
        setIsDeafened,
      }}
    >
      {children}
      {roomToken && process.env.NEXT_PUBLIC_LIVEKIT_URL && (
        <LiveKitRoom
          token={roomToken}
          serverUrl={process.env.NEXT_PUBLIC_LIVEKIT_URL}
          connect={true}
          audio={{
            echoCancellation: true,
            noiseSuppression: userSettings?.noiseSuppression ?? true,
            autoGainControl: true,
          }}
          video={false}
          onDisconnected={leaveRoom}
          style={{ display: 'none' }} // Headless connection
        >
          <RoomAudioRenderer volume={userSettings?.outputVolume ? userSettings.outputVolume / 100 : 1} />
          <VoiceSync 
            setParticipants={setParticipants} 
            isMuted={isMuted || isDeafened}
            inputVolume={userSettings?.inputVolume ? userSettings.inputVolume / 100 : 1}
          />
        </LiveKitRoom>
      )}
    </VoiceContext.Provider>
  );
}

function VoiceSync({ setParticipants, isMuted, inputVolume }: { setParticipants: (p: Participant[]) => void, isMuted: boolean, inputVolume: number }) {
  const participants = useParticipants();
  const { localParticipant } = useLocalParticipant();

  useEffect(() => {
    setParticipants(participants);
  }, [participants, setParticipants]);

  useEffect(() => {
    if (localParticipant) {
      localParticipant.setMicrophoneEnabled(!isMuted);
      // LiveKit doesn't have a direct setVolume on localParticipant for capture, 
      // but we could use a custom processor if needed. For now just mute/unmute.
    }
  }, [isMuted, localParticipant]);

  return null;
}
