'use client';

import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { LiveKitRoom, useParticipants, useLocalParticipant, RoomAudioRenderer } from '@livekit/components-react';
import type { Participant } from 'livekit-client';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { playMuteSound, playUnmuteSound, playDeafenSound, playUndeafenSound } from '@/lib/audio';
import { useRef } from 'react';
import { db } from '@/lib/firebase';
import { doc, setDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { useTower } from '@/providers/TowerProvider';

interface VoiceContextProps {
  activeRoomId: string | null;
  joinRoom: (roomId: string, token: string) => void;
  leaveRoom: () => void;
  participants: Participant[];
  isMuted: boolean;
  setIsMuted: (val: boolean) => void;
  isDeafened: boolean;
  setIsDeafened: (val: boolean) => void;
  audioInputs: MediaDeviceInfo[];
  audioOutputs: MediaDeviceInfo[];
  refreshDevices: () => Promise<void>;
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
  audioInputs: [],
  audioOutputs: [],
  refreshDevices: async () => {},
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
  const [audioInputs, setAudioInputs] = useState<MediaDeviceInfo[]>([]);
  const [audioOutputs, setAudioOutputs] = useState<MediaDeviceInfo[]>([]);
  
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

  const refreshDevices = async () => {
    if (typeof window === 'undefined' || !navigator.mediaDevices) return;
    
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      setAudioInputs(devices.filter(d => d.kind === 'audioinput'));
      setAudioOutputs(devices.filter(d => d.kind === 'audiooutput'));
    } catch (err) {
      console.error('Device enumeration error:', err);
    }
  };

  useEffect(() => {
    refreshDevices();
    // Re-check when devices change
    navigator.mediaDevices?.addEventListener('devicechange', refreshDevices);
    return () => navigator.mediaDevices?.removeEventListener('devicechange', refreshDevices);
  }, []);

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

  // Ses bildirimleri için ref'ler
  const prevMutedRef = useRef<boolean>(isMuted);
  const prevDeafenedRef = useRef<boolean>(isDeafened);

  // Mute/Deafen Ses Bildirimleri
  useEffect(() => {
    if (isMuted !== prevMutedRef.current) {
      if (isMuted) playMuteSound();
      else playUnmuteSound();
      prevMutedRef.current = isMuted;
    }
  }, [isMuted]);

  useEffect(() => {
    if (isDeafened !== prevDeafenedRef.current) {
      if (isDeafened) playDeafenSound();
      else playUndeafenSound();
      prevDeafenedRef.current = isDeafened;
    }
  }, [isDeafened]);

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
        audioInputs,
        audioOutputs,
        refreshDevices,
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
            deviceId: userSettings?.preferredInputId,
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
            activeRoomId={activeRoomId}
          />
        </LiveKitRoom>
      )}
    </VoiceContext.Provider>
  );
}

function VoiceSync({ 
  setParticipants, 
  isMuted, 
  inputVolume,
  activeRoomId 
}: { 
  setParticipants: (p: Participant[]) => void, 
  isMuted: boolean, 
  inputVolume: number,
  activeRoomId: string | null
}) {
  const participants = useParticipants();
  const { localParticipant } = useLocalParticipant();
  const { data: session } = useSession();
  const { activeTowerId } = useTower();

  useEffect(() => {
    setParticipants(participants);
  }, [participants, setParticipants]);

  // Presence Sync to Firestore
  useEffect(() => {
    if (!activeRoomId || !activeTowerId || !session?.user || !localParticipant) return;

    const userId = session.user.id || session.user.email || '';
    const presenceId = `${activeTowerId}_${activeRoomId}_${userId}`;
    const presenceRef = doc(db, 'roomPresences', presenceId);

    const updatePresence = async () => {
      try {
        await setDoc(presenceRef, {
          id: presenceId,
          towerId: activeTowerId,
          roomId: activeRoomId,
          userId,
          name: session.user.nickname || session.user.name || 'Kullanıcı',
          photoURL: session.user.image || '',
          isMuted,
          isSpeaking: localParticipant.isSpeaking,
          lastSeen: serverTimestamp()
        }, { merge: true });
      } catch (err) {
        console.error('Presence sync error:', err);
      }
    };

    updatePresence();

    // Check for speaking changes
    const interval = setInterval(() => {
      if (localParticipant.isSpeaking !== undefined) {
          updatePresence();
      }
    }, 2000); // Throttled updates for speaking status

    return () => {
      clearInterval(interval);
      deleteDoc(presenceRef).catch(console.error);
    };
  }, [activeRoomId, activeTowerId, session, isMuted, localParticipant]);

  useEffect(() => {
    if (localParticipant) {
      localParticipant.setMicrophoneEnabled(!isMuted);
    }
  }, [isMuted, localParticipant]);

  return null;
}
