'use client';

import React, { useEffect, useRef, useState } from 'react';
import { LiveKitRoom, useParticipants, useLocalParticipant, RoomAudioRenderer, useTracks } from '@livekit/components-react';
import type { LocalParticipant, Participant, RemoteParticipant, TrackPublication } from 'livekit-client';
import { Track } from 'livekit-client';
import { useSession } from 'next-auth/react';
import { db } from '@/lib/firebase';
import { doc, setDoc, updateDoc, deleteDoc, serverTimestamp, collection, query, where, onSnapshot } from 'firebase/firestore';
import { useTower } from '@/providers/TowerProvider';
import { getSteamPresence } from '@/lib/steam';
import type { SteamGamePresence } from '@/types';
import { ScreenShareViewer } from '@/components/room/ScreenShareViewer';

/**
 * LiveKit bağlantısını ve oda içi senkronizasyonu (katılımcılar, presence,
 * Steam, ekran paylaşımı) yöneten parça. VoiceProvider bunu yalnızca bir
 * odaya bağlanıldığında ve tembel (lazy) olarak yükler; böylece LiveKit
 * paketleri uygulamanın ilk açılışını yavaşlatmaz.
 */
export interface LiveKitSessionProps {
  token: string;
  serverUrl: string;
  noiseSuppression: boolean;
  selectedInputId: string;
  isDeafened: boolean;
  outputVolume: number;
  onDisconnected: () => void;
  // VoiceSync
  setParticipants: (p: Participant[]) => void;
  isMicMuted: boolean;
  participantVolumes: Record<string, number>;
  activeRoomId: string | null;
  setSteamPresences: React.Dispatch<React.SetStateAction<Record<string, SteamGamePresence>>>;
  onLocalParticipantReady: (lp: LocalParticipant) => void;
  onScreenShareTracksChange: (tracks: TrackPublication[]) => void;
  stopScreenShare: () => Promise<void>;
  isScreenSharing: boolean;
  onLocalScreenShareChange: (isSharing: boolean) => void;
}

type UserSettingsLike = { steamId?: string; showSteamPresence?: boolean } | undefined;

export default function LiveKitSession({
  token,
  serverUrl,
  noiseSuppression,
  selectedInputId,
  isDeafened,
  outputVolume,
  onDisconnected,
  ...syncProps
}: LiveKitSessionProps) {
  return (
    <LiveKitRoom
      token={token}
      serverUrl={serverUrl}
      connect={true}
      audio={{
        echoCancellation: true,
        noiseSuppression,
        autoGainControl: true,
        deviceId: selectedInputId || undefined,
      }}
      video={false}
      onDisconnected={onDisconnected}
      style={{ display: 'none' }}
    >
      {/* Deafen: ses çıkışını sıfırla, mute: mikrofonu kapat — ikisi bağımsız */}
      <RoomAudioRenderer volume={isDeafened ? 0 : Math.min(1, Math.max(0, (outputVolume || 0) / 100))} />
      <VoiceSync isDeafened={isDeafened} {...syncProps} />
    </LiveKitRoom>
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
  onLocalParticipantReady: (lp: LocalParticipant) => void;
  onScreenShareTracksChange: (tracks: TrackPublication[]) => void;
  stopScreenShare: () => Promise<void>;
  isScreenSharing: boolean;
  onLocalScreenShareChange: (isSharing: boolean) => void;
}) {
  const participants = useParticipants();
  const { localParticipant, isScreenShareEnabled } = useLocalParticipant();
  const { data: session } = useSession();
  const { activeTowerId } = useTower();
  const userSettings = (session?.user as { settings?: UserSettingsLike } | undefined)?.settings;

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

  // Presence: nabız at; Strict Mode / yeniden bağlanma silme yarışını yeme.
  const presenceIdRef = useRef<string | null>(null);
  const presenceGenRef = useRef(0);
  const muteRef = useRef(isMicMuted);
  const deafenRef = useRef(isDeafened);
  muteRef.current = isMicMuted;
  deafenRef.current = isDeafened;

  useEffect(() => {
    const userId = session?.user?.id || session?.user?.email || '';
    const nextId = activeRoomId && activeTowerId && session?.user && userId
      ? `${activeTowerId}_${activeRoomId}_${userId}`
      : null;

    const prevId = presenceIdRef.current;
    if (prevId && prevId !== nextId) {
      deleteDoc(doc(db, 'roomPresences', prevId)).catch(() => {});
    }
    presenceIdRef.current = nextId;
    if (!nextId || !activeRoomId || !activeTowerId || !session?.user) return;

    const presenceRef = doc(db, 'roomPresences', nextId);
    const write = () => {
      const payload: Record<string, unknown> = {
        id: nextId,
        towerId: activeTowerId,
        roomId: activeRoomId,
        userId,
        name: session.user.nickname || session.user.name || 'Kullanıcı',
        photoURL: session.user.image || '',
        isMuted: muteRef.current,
        isDeafened: deafenRef.current,
        lastSeen: serverTimestamp(),
      };
      if (localSteamPresenceRef.current) payload.steamPresence = localSteamPresenceRef.current;
      return setDoc(presenceRef, payload, { merge: true });
    };

    const gen = ++presenceGenRef.current;
    write().catch(console.error);

    const heartbeat = window.setInterval(() => {
      updateDoc(presenceRef, { lastSeen: serverTimestamp() }).catch(() => {
        write().catch(() => {});
      });
    }, 20_000);

    const flush = () => {
      deleteDoc(doc(db, 'roomPresences', nextId)).catch(() => {});
    };
    window.addEventListener('pagehide', flush);

    return () => {
      window.clearInterval(heartbeat);
      window.removeEventListener('pagehide', flush);
      const leavingId = nextId;
      window.setTimeout(() => {
        if (presenceGenRef.current !== gen) return;
        if (presenceIdRef.current === leavingId) {
          deleteDoc(doc(db, 'roomPresences', leavingId)).catch(() => {});
        }
      }, 700);
    };
  }, [activeRoomId, activeTowerId, session?.user?.id, session?.user?.email, session?.user?.nickname, session?.user?.name, session?.user?.image]);

  useEffect(() => {
    const presenceId = presenceIdRef.current;
    if (!presenceId) return;
    const patch: Record<string, unknown> = {
      isMuted: isMicMuted,
      isDeafened,
      lastSeen: serverTimestamp(),
    };
    if (localSteamPresenceRef.current) patch.steamPresence = localSteamPresenceRef.current;
    updateDoc(doc(db, 'roomPresences', presenceId), patch).catch(() => {});
  }, [isMicMuted, isDeafened]);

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
