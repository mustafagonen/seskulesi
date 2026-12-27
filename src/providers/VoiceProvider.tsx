'use client';

import React, { createContext, useContext, useState, useEffect, useRef, useCallback, ReactNode } from 'react';
import dynamic from 'next/dynamic';
import type { LocalParticipant, Participant, TrackPublication } from 'livekit-client';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import { playMuteSound, playUnmuteSound, playDeafenSound, playUndeafenSound } from '@/lib/audio';
import { probeLiveKit } from '@/lib/livekit-errors';
import { isSuper } from '@/lib/roles';
import { updateUserSettings } from '@/lib/user';
import type { SteamGamePresence, UserSettings } from '@/types';

// LiveKit paketleri ağırdır; yalnızca bir odaya bağlanınca yüklenir.
// Uygulama açıldıktan kısa süre sonra boşta (idle) ön-yükleme yapılır,
// böylece ilk "Odaya Katıl" tıklamasında ek bekleme olmaz.
const loadLiveKitSession = () => import('./LiveKitSession');
const LiveKitSession = dynamic(loadLiveKitSession, { ssr: false });

export type MicPermissionState = 'unknown' | 'granted' | 'denied' | 'prompt';

interface VoiceContextProps {
  activeRoomId: string | null;
  joinRoom: (roomId: string, token: string, serverUrl: string) => void;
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
  /** Odadaki herkes için ortak çarpan. 100 = kişisel sesler olduğu gibi. */
  roomGain: number;
  setRoomGain: (vol: number) => void;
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
  roomGain: 100,
  setRoomGain: () => {},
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
  const [liveKitUrl, setLiveKitUrl] = useState('');
  const [participants, setParticipants] = useState<Participant[]>([]);
  const participantsRef = useRef<Participant[]>([]);
  useEffect(() => { participantsRef.current = participants; }, [participants]);
  /** Ortak ses bir kez oynatıldıysa, bireysel kayıtlar ezilir. Sonraki tekil ayarlar burada durur. */
  const gainLockRef = useRef(false);
  const sinceGainRef = useRef<Record<string, number>>({});
  const [isMuted, setIsMuted] = useState(false);
  const [isDeafened, setIsDeafened] = useState(false);
  const [audioInputs, setAudioInputs] = useState<MediaDeviceInfo[]>([]);
  const [audioOutputs, setAudioOutputs] = useState<MediaDeviceInfo[]>([]);
  const [micPermission, setMicPermission] = useState<MicPermissionState>('unknown');
  const [participantVolumes, setParticipantVolumes] = useState<Record<string, number>>({});
  const [roomGain, setRoomGainState] = useState(100);
  const [outputVolume, setOutputVolumeState] = useState(100);
  const [inputVolume, setInputVolumeState] = useState(100);
  const [selectedInputId, setSelectedInputIdState] = useState('');
  const [selectedOutputId, setSelectedOutputIdState] = useState('');
  const [noiseSuppression, setNoiseSuppressionState] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [screenShareTracks, setScreenShareTracks] = useState<TrackPublication[]>([]);
  const settingsInitialized = useRef(false);

  const router = useRouter();
  const { data: session } = useSession();
  const userSettings = session?.user?.settings;

  // Kullanıcı ayarlarını session'dan yükle (sadece bir kez)
  useEffect(() => {
    if (userSettings && !settingsInitialized.current) {
      settingsInitialized.current = true;
      if (userSettings.outputVolume !== undefined) setOutputVolumeState(Math.min(100, Math.max(0, userSettings.outputVolume)));
      if (userSettings.roomGain !== undefined) setRoomGainState(Math.min(100, Math.max(0, userSettings.roomGain)));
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
  const saveSettings = useCallback((patch: Partial<UserSettings>) => {
    const uid = session?.user?.id || session?.user?.email || '';
    if (!uid) return;
    if (saveSettingsTimeout.current) clearTimeout(saveSettingsTimeout.current);
    saveSettingsTimeout.current = setTimeout(() => {
      updateUserSettings(uid, patch).catch(console.error);
    }, 800);
  }, [session?.user]);

  const setRoomGain = useCallback((vol: number) => {
    const clamped = Math.min(100, Math.max(0, Math.round(vol)));
    gainLockRef.current = true;
    sinceGainRef.current = {};
    setRoomGainState(clamped);
    setParticipantVolumes(prev => {
      const updated = { ...prev };
      for (const p of participantsRef.current) {
        if (!p.isLocal) updated[p.identity] = clamped;
      }
      const uid = session?.user?.id || session?.user?.email || '';
      if (uid) {
        if (saveSettingsTimeout.current) clearTimeout(saveSettingsTimeout.current);
        saveSettingsTimeout.current = setTimeout(() => {
          updateUserSettings(uid, { roomGain: clamped, participantVolumes: updated }).catch(console.error);
        }, 400);
      }
      return updated;
    });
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
    if (gainLockRef.current) sinceGainRef.current[identity] = clamped;
    setParticipantVolumes(prev => {
      const updated = { ...prev, [identity]: clamped };
      const uid = session?.user?.id || session?.user?.email || '';
      if (uid) {
        if (saveSettingsTimeout.current) clearTimeout(saveSettingsTimeout.current);
        saveSettingsTimeout.current = setTimeout(() => {
          updateUserSettings(uid, { participantVolumes: updated }).catch(console.error);
        }, 800);
      }
      return updated;
    });
  }, [session?.user]);

  // Ortak ses açıkken odaya sonradan giren de aynı seviyeden gelir.
  useEffect(() => {
    if (!gainLockRef.current) return;
    setParticipantVolumes(prev => {
      const next = { ...prev };
      let changed = false;
      for (const p of participants) {
        if (p.isLocal) continue;
        const pinned = sinceGainRef.current[p.identity];
        const target = pinned !== undefined ? pinned : roomGain;
        if (next[p.identity] !== target) {
          next[p.identity] = target;
          changed = true;
        }
      }
      if (!changed) return prev;
      const uid = session?.user?.id || session?.user?.email || '';
      if (uid) {
        if (saveSettingsTimeout.current) clearTimeout(saveSettingsTimeout.current);
        saveSettingsTimeout.current = setTimeout(() => {
          updateUserSettings(uid, { participantVolumes: next }).catch(console.error);
        }, 400);
      }
      return next;
    });
  }, [participants, roomGain, session?.user]);

  // Az önce terk edilen oda: hâlâ açık olan eski oda sayfasının aynı odaya
  // anında yeniden bağlanmasını engeller. Yalnızca AYNI oda ve kısa bir süre
  // için geçerlidir; başka bir odaya geçiş beklemeden yapılabilir.
  const activeRoomIdRef = useRef<string | null>(null);
  useEffect(() => { activeRoomIdRef.current = activeRoomId; }, [activeRoomId]);
  const justLeftRef = useRef<{ roomId: string; until: number } | null>(null);

  const joinRoom = useCallback((roomId: string, token: string, serverUrl: string) => {
    const left = justLeftRef.current;
    if (left && left.roomId === roomId && Date.now() < left.until) return;
    justLeftRef.current = null;
    setActiveRoomId(prev => {
      if (prev === roomId) return prev;
      return roomId;
    });
    setRoomToken(prev => {
      if (prev === token) return prev;
      return token;
    });
    setLiveKitUrl(serverUrl);
  }, []);

  const leaveRoom = useCallback(() => {
    const leaving = activeRoomIdRef.current;
    if (leaving) justLeftRef.current = { roomId: leaving, until: Date.now() + 1200 };
    setActiveRoomId(null);
    setRoomToken(null);
    setParticipants([]);
  }, []);

  // Bağlantı kurulamazsa sebebini göster. Sabit referans kalmalı: LiveKitRoom
  // onError değişince yeniden bağlanır; güncel değerler bu yüzden ref'te.
  const connectionRef = useRef({ url: '', token: '', isSuper: false });
  useEffect(() => {
    connectionRef.current.isSuper = isSuper(session?.user?.email);
    // Kopuş olayı hatadan önce gelip token'ı temizleyebilir; son denemeyi sakla.
    if (roomToken) Object.assign(connectionRef.current, { url: liveKitUrl, token: roomToken });
  }, [liveKitUrl, roomToken, session?.user?.email]);

  const handleConnectionError = useCallback(async (error: Error) => {
    // Mikrofon hataları da buraya düşer; onlar odadan çıkarmamalı.
    if (error.name !== 'ConnectionError') {
      console.warn('[LiveKit]', error);
      return;
    }
    // Bağlanırken odadan çıkıldı: hata değil.
    if ((error as Error & { reasonName?: string }).reasonName === 'Cancelled') return;
    const { url, token, isSuper: canFix } = connectionRef.current;
    console.error('[LiveKit] odaya bağlanılamadı:', error);
    leaveRoom();
    const problem = await probeLiveKit(url, token).catch(() => null);
    toast.error('Sesli odaya bağlanılamadı', {
      id: 'livekit-connection',
      duration: 15_000,
      description: problem?.message ?? 'Ses sunucusuna ulaşılamadı. Birazdan tekrar deneyin.',
      action: canFix
        ? { label: 'Sistem Ayarları', onClick: () => router.push('/settings/livekit') }
        : undefined,
    });
  }, [leaveRoom, router]);

  // LiveKit paketlerini uygulama boşta kalınca arka planda ön-yükle
  useEffect(() => {
    const w = window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number };
    let timer: ReturnType<typeof setTimeout> | null = null;
    const preload = () => { loadLiveKitSession().catch(() => {}); };
    if (typeof w.requestIdleCallback === 'function') {
      w.requestIdleCallback(preload, { timeout: 4000 });
    } else {
      timer = setTimeout(preload, 2500);
    }
    return () => { if (timer) clearTimeout(timer); };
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
    } catch (err) {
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
  const localParticipantRef = useRef<LocalParticipant | null>(null);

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
    } catch (err) {
      // Kullanıcı native diyaloğu iptal ettiyse sessizce geç
      if (!(err instanceof Error) || (err.name !== 'NotAllowedError' && err.name !== 'AbortError')) {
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
        roomGain,
        setRoomGain,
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
      {roomToken && liveKitUrl && (
        <LiveKitSession
          token={roomToken}
          serverUrl={liveKitUrl}
          noiseSuppression={noiseSuppression}
          selectedInputId={selectedInputId}
          isDeafened={isDeafened}
          outputVolume={outputVolume}
          roomGain={roomGain}
          onDisconnected={leaveRoom}
          onError={handleConnectionError}
          setParticipants={setParticipants}
          isMicMuted={isMuted}
          participantVolumes={participantVolumes}
          activeRoomId={activeRoomId}
          setSteamPresences={setSteamPresences}
          onLocalParticipantReady={(lp) => { localParticipantRef.current = lp; }}
          onScreenShareTracksChange={(tracks) => {
            setScreenShareTracks(tracks);
            setIsScreenSharing(tracks.some(t => t.isLocal));
          }}
          stopScreenShare={stopScreenShare}
          isScreenSharing={isScreenSharing}
          onLocalScreenShareChange={setIsScreenSharing}
        />
      )}
    </VoiceContext.Provider>
  );
}
