'use client';

import React, { createContext, useContext, useState, useEffect, useRef, useCallback, ReactNode } from 'react';
import { LiveKitRoom, useParticipants, useLocalParticipant, RoomAudioRenderer, useTracks } from '@livekit/components-react';
import type { Participant, RemoteParticipant, TrackPublication } from 'livekit-client';
import { Track } from 'livekit-client';
import { useSession } from 'next-auth/react';
import { playMuteSound, playUnmuteSound, playDeafenSound, playUndeafenSound } from '@/lib/audio';
import { db } from '@/lib/firebase';
import { doc, setDoc, updateDoc, deleteDoc, serverTimestamp, collection, query, where, onSnapshot } from 'firebase/firestore';
import { useTower } from '@/providers/TowerProvider';
import { updateUserSettings } from '@/lib/user';
import { getSteamPresence } from '@/lib/steam';
import type { SteamGamePresence } from '@/types';
import { ScreenShareViewer } from '@/components/room/ScreenShareViewer';

export type MicPermissionState = 'unknown' | 'granted' | 'denied' | 'prompt';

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
  // İzin yönetimi
  micPermission: MicPermissionState;
  requestMicPermission: () => Promise<boolean>;
  // Kişi bazlı ses seviyeleri
  participantVolumes: Record<string, number>;
  setParticipantVolume: (identity: string, volume: number) => void;
  // Ses seviyeleri
  outputVolume: number;
  setOutputVolume: (vol: number) => void;
  inputVolume: number;
  setInputVolume: (vol: number) => void;
  // Seçili cihazlar
  selectedInputId: string;
  setSelectedInputId: (id: string) => void;
  selectedOutputId: string;
  setSelectedOutputId: (id: string) => void;
  // Gürültü bastırma
  noiseSuppression: boolean;
  setNoiseSuppression: (val: boolean) => void;
  // Steam Rich Presence
  steamPresences: Record<string, SteamGamePresence>;
  setSteamPresenceForUser: (userId: string, presence: SteamGamePresence) => void;
  // Ekran paylaşımı
  isScreenSharing: boolean;
  startScreenShare: () => Promise<void>;
  stopScreenShare: () => Promise<void>;
  screenShareTracks: TrackPublication[];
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
  micPermission: 'unknown',
  requestMicPermission: async () => false,
  participantVolumes: {},
  setParticipantVolume: () => {},
  outputVolume: 100,
  setOutputVolume: () => {},
  inputVolume: 100,
  setInputVolume: () => {},
  selectedInputId: '',
  setSelectedInputId: () => {},
  selectedOutputId: '',
  setSelectedOutputId: () => {},
  noiseSuppression: true,
  setNoiseSuppression: () => {},
  steamPresences: {},
  setSteamPresenceForUser: () => {},
  isScreenSharing: false,
  startScreenShare: async () => {},
  stopScreenShare: async () => {},
  screenShareTracks: [],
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
  const [micPermission, setMicPermission] = useState<MicPermissionState>('unknown');
  const [participantVolumes, setParticipantVolumes] = useState<Record<string, number>>({});
  const [outputVolume, setOutputVolumeState] = useState(100);
  const [inputVolume, setInputVolumeState] = useState(100);
  const [selectedInputId, setSelectedInputIdState] = useState('');
  const [selectedOutputId, setSelectedOutputIdState] = useState('');
  const [noiseSuppression, setNoiseSuppressionState] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [screenShareTracks, setScreenShareTracks] = useState<TrackPublication[]>([]);
  const settingsInitialized = useRef(false);

  const { data: session } = useSession();
  const userSettings = (session?.user as any)?.settings;

  // Kullanıcı ayarlarını session'dan yükle (sadece bir kez)
  useEffect(() => {
    if (userSettings && !settingsInitialized.current) {
      settingsInitialized.current = true;
      if (userSettings.outputVolume !== undefined) setOutputVolumeState(Math.min(100, Math.max(0, userSettings.outputVolume)));
      if (userSettings.inputVolume !== undefined) setInputVolumeState(Math.min(100, Math.max(0, userSettings.inputVolume)));
      if (userSettings.preferredInputId) setSelectedInputIdState(userSettings.preferredInputId);
      if (userSettings.preferredOutputId) setSelectedOutputIdState(userSettings.preferredOutputId);
      if (userSettings.noiseSuppression !== undefined) setNoiseSuppressionState(userSettings.noiseSuppression);
      if (userSettings.participantVolumes) {
        const sanitized: Record<string, number> = {};
        Object.entries(userSettings.participantVolumes).forEach(([k, v]) => {
          sanitized[k] = Math.min(100, Math.max(0, Number(v) || 0));
        });
        setParticipantVolumes(sanitized);
      }
    }
  }, [userSettings]);

  // Ayarları Firestore'a kaydet (debounced)
  const saveSettingsTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveSettings = useCallback((patch: Record<string, any>) => {
    const uid = (session?.user as any)?.id || session?.user?.email || '';
    if (!uid) return;
    if (saveSettingsTimeout.current) clearTimeout(saveSettingsTimeout.current);
    saveSettingsTimeout.current = setTimeout(() => {
      updateUserSettings(uid, patch).catch(console.error);
    }, 800);
  }, [session?.user]);

  const setOutputVolume = useCallback((vol: number) => {
    const clamped = Math.min(100, Math.max(0, Math.round(vol)));
    setOutputVolumeState(clamped);
    saveSettings({ outputVolume: clamped });
  }, [saveSettings]);

  const setInputVolume = useCallback((vol: number) => {
    const clamped = Math.min(100, Math.max(0, Math.round(vol)));
    setInputVolumeState(clamped);
    saveSettings({ inputVolume: clamped });
  }, [saveSettings]);

  const setSelectedInputId = useCallback((id: string) => {
    setSelectedInputIdState(id);
    saveSettings({ preferredInputId: id });
  }, [saveSettings]);

  const setSelectedOutputId = useCallback((id: string) => {
    setSelectedOutputIdState(id);
    saveSettings({ preferredOutputId: id });
  }, [saveSettings]);

  const setNoiseSuppression = useCallback((val: boolean) => {
    setNoiseSuppressionState(val);
    saveSettings({ noiseSuppression: val });
  }, [saveSettings]);

  // Kişi bazlı ses seviyesi — Firestore'a kaydet
  const setParticipantVolume = useCallback((identity: string, volume: number) => {
    const clamped = Math.min(100, Math.max(0, Math.round(volume)));
    setParticipantVolumes(prev => {
      const updated = { ...prev, [identity]: clamped };
      const uid = (session?.user as any)?.id || session?.user?.email || '';
      if (uid) {
        if (saveSettingsTimeout.current) clearTimeout(saveSettingsTimeout.current);
        saveSettingsTimeout.current = setTimeout(() => {
          updateUserSettings(uid, { participantVolumes: updated }).catch(console.error);
        }, 800);
      }
      return updated;
    });
  }, [session?.user]);

  const isLeavingRef = useRef(false);

  const joinRoom = useCallback((roomId: string, token: string) => {
    if (isLeavingRef.current) return;
    setActiveRoomId(prev => {
      if (prev === roomId) return prev;
      return roomId;
    });
    setRoomToken(prev => {
      if (prev === token) return prev;
      return token;
    });
  }, []);

  const leaveRoom = useCallback(() => {
    isLeavingRef.current = true;
    setActiveRoomId(null);
    setRoomToken(null);
    setParticipants([]);
    setTimeout(() => {
      isLeavingRef.current = false;
    }, 2000);
  }, []);

  // Mikrofon izni kontrol
  const checkMicPermission = useCallback(async () => {
    if (typeof window === 'undefined') return;
    try {
      if (navigator.permissions) {
        const result = await navigator.permissions.query({ name: 'microphone' as PermissionName });
        setMicPermission(result.state as MicPermissionState);
        result.onchange = () => setMicPermission(result.state as MicPermissionState);
      }
    } catch {
      // Permissions API desteklenmiyorsa yok say
    }
  }, []);

  const refreshDevices = useCallback(async () => {
    if (typeof window === 'undefined' || !navigator.mediaDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const inputs = devices.filter(d => d.kind === 'audioinput');
      const outputs = devices.filter(d => d.kind === 'audiooutput');
      setAudioInputs(inputs);
      setAudioOutputs(outputs);
      // Etiketler doluysa kesin izin var
      const hasLabels = inputs.some(d => d.label !== '');
      if (hasLabels) {
        setMicPermission('granted');
      }
    } catch (err) {
      console.error('Device enumeration error:', err);
    }
  }, []);

  const requestMicPermission = useCallback(async (): Promise<boolean> => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach(t => t.stop());
      setMicPermission('granted');
      await refreshDevices();
      return true;
    } catch (err: any) {
      console.warn('getUserMedia error:', err);
      try {
        if (navigator.permissions) {
          const p = await navigator.permissions.query({ name: 'microphone' as PermissionName });
          setMicPermission(p.state as MicPermissionState);
        } else {
          setMicPermission('denied');
        }
      } catch {
        setMicPermission('denied');
      }
      return false;
    }
  }, [refreshDevices]);

  useEffect(() => {
    checkMicPermission();
    refreshDevices();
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

  const [steamPresences, setSteamPresences] = useState<Record<string, SteamGamePresence>>({});

  const setSteamPresenceForUser = useCallback((userId: string, presence: SteamGamePresence) => {
    setSteamPresences(prev => ({ ...prev, [userId]: presence }));
  }, []);

  // ─── Ekran Paylaşımı ───────────────────────────────────────────────────────
  // localParticipant VoiceSync'ten dışarıya aktarılıyor, burada ref ile tutuyoruz
  const localParticipantRef = useRef<any>(null);

  const startScreenShare = useCallback(async () => {
    if (!localParticipantRef.current) return;
    try {
      await localParticipantRef.current.setScreenShareEnabled(true, {
        audio: true,
        selfBrowserSurface: 'include',
        surfaceSwitching: 'include',
        systemAudio: 'include',
      });
      setIsScreenSharing(true);
    } catch (err: any) {
      // Kullanıcı native diyaloğu iptal ettiyse sessizce geç
      if (err?.name !== 'NotAllowedError' && err?.name !== 'AbortError') {
        console.error('[ScreenShare] start error:', err);
      }
    }
  }, []);

  const stopScreenShare = useCallback(async () => {
    if (!localParticipantRef.current) return;
    try {
      await localParticipantRef.current.setScreenShareEnabled(false);
    } catch (err) {
      console.error('[ScreenShare] stop error:', err);
    } finally {
      setIsScreenSharing(false);
    }
  }, []);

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
        micPermission,
        requestMicPermission,
        participantVolumes,
        setParticipantVolume,
        outputVolume,
        setOutputVolume,
        inputVolume,
        setInputVolume,
        selectedInputId,
        setSelectedInputId,
        selectedOutputId,
        setSelectedOutputId,
        noiseSuppression,
        setNoiseSuppression,
        steamPresences,
        setSteamPresenceForUser,
        isScreenSharing,
        startScreenShare,
        stopScreenShare,
        screenShareTracks,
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
            noiseSuppression,
            autoGainControl: true,
            deviceId: selectedInputId || undefined,
          }}
          video={false}
          onDisconnected={leaveRoom}
          style={{ display: 'none' }}
        >
          {/* Deafen: ses çıkışını sıfırla, mute: mikrofonu kapat — ikisi bağımsız */}
          <RoomAudioRenderer volume={isDeafened ? 0 : Math.min(1, Math.max(0, (outputVolume || 0) / 100))} />
          <VoiceSync
            setParticipants={setParticipants}
            isMicMuted={isMuted}
            isDeafened={isDeafened}
            participantVolumes={participantVolumes}
            activeRoomId={activeRoomId}
            setSteamPresences={setSteamPresences}
            onLocalParticipantReady={(lp) => { localParticipantRef.current = lp; }}
            onScreenShareTracksChange={(tracks) => {
              setScreenShareTracks(tracks);
              setIsScreenSharing(tracks.some(t => (t as any).isLocal));
            }}
            stopScreenShare={stopScreenShare}
            isScreenSharing={isScreenSharing}
            onLocalScreenShareChange={setIsScreenSharing}
          />
        </LiveKitRoom>
      )}
    </VoiceContext.Provider>
  );
}

function VoiceSync({
  setParticipants,
  isMicMuted,
  isDeafened,
  participantVolumes,
  activeRoomId,
  setSteamPresences,
  onLocalParticipantReady,
  onScreenShareTracksChange,
  stopScreenShare,
  isScreenSharing,
  onLocalScreenShareChange,
}: {
  setParticipants: (p: Participant[]) => void;
  isMicMuted: boolean;
  isDeafened: boolean;
  participantVolumes: Record<string, number>;
  activeRoomId: string | null;
  setSteamPresences: React.Dispatch<React.SetStateAction<Record<string, SteamGamePresence>>>;
  onLocalParticipantReady: (lp: any) => void;
  onScreenShareTracksChange: (tracks: TrackPublication[]) => void;
  stopScreenShare: () => Promise<void>;
  isScreenSharing: boolean;
  onLocalScreenShareChange: (isSharing: boolean) => void;
}) {
  const participants = useParticipants();
  const { localParticipant, isScreenShareEnabled } = useLocalParticipant();
  const { data: session } = useSession();
  const { activeTowerId } = useTower();
  const userSettings = (session?.user as any)?.settings;

  // localParticipant ref'i dışarıya ver
  useEffect(() => {
    if (localParticipant) onLocalParticipantReady(localParticipant);
  }, [localParticipant, onLocalParticipantReady]);

  // Ekran paylaşımı track'lerini izle
  const screenTracks = useTracks([Track.Source.ScreenShare], { onlySubscribed: false });
  useEffect(() => {
    const pubs = screenTracks
      .filter(ref => ref.publication)
      .map(ref => ref.publication as TrackPublication);
    onScreenShareTracksChange(pubs);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screenTracks.map(t => t.publication?.trackSid).join(',')]);

  // isScreenShareEnabled değişince parent'ı güncelle (tarayıcının native durdurma butonu dahil)
  useEffect(() => {
    onLocalScreenShareChange(isScreenShareEnabled);
  }, [isScreenShareEnabled, onLocalScreenShareChange]);

  const prevSignatureRef = useRef<string>('');
  useEffect(() => {
    // Sadece katılımcı listesi veya mute/speaking durumları gerçekten değiştiğinde state güncelle
    const signature = participants.map(p => `${p.identity}_${p.isSpeaking ? '1' : '0'}_${p.isMicrophoneEnabled ? '1' : '0'}`).join('|');
    if (prevSignatureRef.current !== signature) {
      prevSignatureRef.current = signature;
      setParticipants(participants);
    }
  }, [participants, setParticipants]);

  // Kişi bazlı ses seviyelerini remote katılımcılara uygula (sadece değiştiğinde)
  const lastAppliedVolumesRef = useRef<Record<string, number>>({});
  useEffect(() => {
    participants.forEach(p => {
      if (p.isLocal) return;
      const vol = participantVolumes[p.identity];
      if (vol !== undefined && lastAppliedVolumesRef.current[p.identity] !== vol) {
        try {
          const clamped = Math.min(1, Math.max(0, Number(vol) / 100));
          (p as RemoteParticipant).setVolume(clamped);
          lastAppliedVolumesRef.current[p.identity] = vol;
        } catch (err) {
          console.warn('[VoiceSync] Failed to set participant volume:', err);
        }
      }
    });
  }, [participants, participantVolumes]);

  // Kuledeki roomPresences'ları dinle ve steamPresences haritasını anlık güncelle
  useEffect(() => {
    if (!activeTowerId) return;
    const q = query(collection(db, 'roomPresences'), where('towerId', '==', activeTowerId));
    const unsub = onSnapshot(q, (snap) => {
      const presences: Record<string, SteamGamePresence> = {};
      snap.docs.forEach(d => {
        const data = d.data();
        if (data.userId && data.steamPresence) {
          presences[data.userId] = data.steamPresence;
        }
      });
      setSteamPresences(prev => ({ ...prev, ...presences }));
    });
    return () => unsub();
  }, [activeTowerId, setSteamPresences]);

  // Steam Game Presence polling for local user (Live from Firestore)
  const localSteamPresenceRef = useRef<SteamGamePresence | null>(null);
  const [liveSteamId, setLiveSteamId] = useState<string>(userSettings?.steamId || '');
  const [liveShowSteam, setLiveShowSteam] = useState<boolean>(userSettings?.showSteamPresence !== false);

  useEffect(() => {
    const userId = session?.user?.id || session?.user?.email;
    if (!userId || userId.startsWith('guest_')) return;

    const unsub = onSnapshot(doc(db, 'users', userId), (snap) => {
      if (snap.exists()) {
        const s = snap.data().settings;
        if (s) {
          setLiveSteamId(s.steamId || '');
          setLiveShowSteam(s.showSteamPresence !== false);
        }
      }
    });
    return () => unsub();
  }, [session?.user?.id, session?.user?.email]);

  useEffect(() => {
    if (!liveSteamId || !liveShowSteam) {
      localSteamPresenceRef.current = null;
      return;
    }

    const fetchMySteam = async () => {
      try {
        const presence = await getSteamPresence(liveSteamId);
        if (presence) {
          localSteamPresenceRef.current = presence;
          const myId = session?.user?.id || session?.user?.email || '';
          const localIdentity = localParticipant?.identity;
          
          setSteamPresences(prev => {
            const next = { ...prev };
            if (myId) next[myId] = presence;
            if (localIdentity) next[localIdentity] = presence;
            return next;
          });

          // Aktif odada ise presence dokümanını da güncelle
          const userId = session?.user?.id || session?.user?.email;
          if (activeRoomId && activeTowerId && userId) {
            const presenceId = `${activeTowerId}_${activeRoomId}_${userId}`;
            updateDoc(doc(db, 'roomPresences', presenceId), { steamPresence: presence }).catch(() => {});
          }
        }
      } catch (err) {
        console.error('Steam presence fetch error:', err);
      }
    };

    fetchMySteam();
    const interval = setInterval(fetchMySteam, 30000); // 30 saniyede bir güncelle
    return () => clearInterval(interval);
  }, [liveSteamId, liveShowSteam, session?.user?.id, session?.user?.email, localParticipant?.identity, activeRoomId, activeTowerId, setSteamPresences]);

  // Presence Sync to Firestore — Doküman oluştur ve odadan ayrılınca sil
  useEffect(() => {
    if (!activeRoomId || !activeTowerId || !session?.user) return;

    const userId = session.user.id || session.user.email || '';
    const presenceId = `${activeTowerId}_${activeRoomId}_${userId}`;
    const presenceRef = doc(db, 'roomPresences', presenceId);

    const initialData: any = {
      id: presenceId,
      towerId: activeTowerId,
      roomId: activeRoomId,
      userId,
      name: session.user.nickname || session.user.name || 'Kullanıcı',
      photoURL: session.user.image || '',
      isMuted: isMicMuted,
      isDeafened,
      lastSeen: serverTimestamp(),
    };
    if (localSteamPresenceRef.current) {
      initialData.steamPresence = localSteamPresenceRef.current;
    }

    setDoc(presenceRef, initialData, { merge: true }).catch(console.error);

    return () => {
      deleteDoc(presenceRef).catch(() => {});
    };
  }, [activeRoomId, activeTowerId, session?.user?.id, session?.user?.email]);

  // Sadece isMicMuted veya isDeafened değiştiğinde Firestore presence dokümanını güncelle
  useEffect(() => {
    if (!activeRoomId || !activeTowerId || !session?.user) return;

    const userId = session.user.id || session.user.email || '';
    const presenceId = `${activeTowerId}_${activeRoomId}_${userId}`;
    const presenceRef = doc(db, 'roomPresences', presenceId);

    const patch: any = {
      isMuted: isMicMuted,
      isDeafened,
      lastSeen: serverTimestamp(),
    };
    if (localSteamPresenceRef.current) {
      patch.steamPresence = localSteamPresenceRef.current;
    }

    updateDoc(presenceRef, patch).catch(() => {});
  }, [activeRoomId, activeTowerId, session?.user?.id, isMicMuted, isDeafened]);

  // Mikrofonu sadece gerçek mute durumuna göre aç/kapat — deafen etkilememeli
  useEffect(() => {
    if (localParticipant) {
      localParticipant.setMicrophoneEnabled(!isMicMuted);
    }
  }, [isMicMuted, localParticipant]);

  return (
    <ScreenShareViewer
      isLocalSharing={isScreenSharing}
      onStopSharing={stopScreenShare}
    />
  );
}
