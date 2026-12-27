'use client';

import React, { useEffect, useRef, useState } from 'react';
import { LiveKitRoom, useParticipants, useLocalParticipant, useRoomContext, RoomAudioRenderer, useTracks } from '@livekit/components-react';
import type { LocalParticipant, Participant, RemoteParticipant, TrackPublication } from 'livekit-client';
import { ConnectionState, RoomEvent, Track } from 'livekit-client';
import { useSession } from 'next-auth/react';
import { db } from '@/lib/firebase';
import { doc, setDoc, updateDoc, deleteDoc, serverTimestamp, collection, query, where, onSnapshot } from 'firebase/firestore';
import { useTower } from '@/providers/TowerProvider';
import { getBatchSteamPresence, getSteamPresence } from '@/lib/steam';
import type { SteamGamePresence } from '@/types';
import { ScreenShareViewer } from '@/components/room/ScreenShareViewer';
import { closeVisit, openVisit, touchVisit } from '@/lib/history/record';
import { cachedSteamLink } from '@/lib/steam-links';
import { PRESENCE_HEARTBEAT_MS } from '@/hooks/useTowerData';
import { LIVE_TOPIC, receiveLive, refreshTables, setPeerNudge } from '@/lib/games/live-client';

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
  roomGain: number;
  onDisconnected: () => void;
  /** Sabit referans olmalı: değişirse LiveKitRoom yeniden bağlanır. */
  onError: (error: Error) => void;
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

/** LiveKit'te görünmeyen kişinin oda kaydı bu süre sonunda silinir (yeniden bağlanana pay). */
const GHOST_MS = 30_000;

/** Steam bilgisinin yalnızca içeriği; saat damgası her sorguda değişir. */
const steamSignature = (p: SteamGamePresence) => JSON.stringify({ ...p, lastUpdated: 0 });

type UserSettingsLike = { steamId?: string; showSteamPresence?: boolean } | undefined;

export default function LiveKitSession({
  token,
  serverUrl,
  noiseSuppression,
  selectedInputId,
  isDeafened,
  outputVolume,
  roomGain,
  onDisconnected,
  onError,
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
      onError={onError}
      style={{ display: 'none' }}
    >
      {/* Deafen: ses çıkışını sıfırla, mute: mikrofonu kapat — ikisi bağımsız */}
      <RoomAudioRenderer volume={isDeafened ? 0 : 1} />
      <VoiceSync isDeafened={isDeafened} outputVolume={outputVolume} roomGain={roomGain} {...syncProps} />
    </LiveKitRoom>
  );
}

function VoiceSync({
  setParticipants,
  isMicMuted,
  isDeafened,
  outputVolume,
  roomGain,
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
  outputVolume: number;
  roomGain: number;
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
      const personal = participantVolumes[p.identity] ?? roomGain;
      const applied = isDeafened
        ? 0
        : Math.min(100, Math.max(0, Math.round(personal * ((outputVolume || 0) / 100))));
      if (lastAppliedVolumesRef.current[p.identity] !== applied) {
        try {
          (p as RemoteParticipant).setVolume(applied / 100);
          lastAppliedVolumesRef.current[p.identity] = applied;
        } catch (err) {
          console.warn('[VoiceSync] Failed to set participant volume:', err);
        }
      }
    });
  }, [participants, participantVolumes, roomGain, outputVolume, isDeafened]);

  const room = useRoomContext();

  // Oyun masaları Firestore'dan değil, bu kanaldan gelir (bkz. lib/games/live.ts).
  useEffect(() => {
    if (!activeRoomId) return;
    const onData = (data: Uint8Array, from?: RemoteParticipant, _kind?: unknown, topic?: string) => {
      if (topic === LIVE_TOPIC) void receiveLive(activeRoomId, data, !from);
    };
    // Kopukken kaçan paketler için liste yeniden istenir.
    const onBack = () => refreshTables(activeRoomId);
    room.on(RoomEvent.DataReceived, onData);
    room.on(RoomEvent.Connected, onBack);
    room.on(RoomEvent.Reconnected, onBack);
    setPeerNudge(() => {
      room.localParticipant.publishData(new Uint8Array([1]), { reliable: true, topic: LIVE_TOPIC }).catch(() => {});
    });
    return () => {
      room.off(RoomEvent.DataReceived, onData);
      room.off(RoomEvent.Connected, onBack);
      room.off(RoomEvent.Reconnected, onBack);
      setPeerNudge(null);
    };
  }, [room, activeRoomId]);

  // Kuledeki roomPresences'ları dinle: Steam haritası ve kimlerin seste olduğu buradan gelir.
  const towerPeopleRef = useRef<{ docId: string; userId: string; roomId: string }[]>([]);
  const [towerPeopleKey, setTowerPeopleKey] = useState('');
  useEffect(() => {
    if (!db || !activeTowerId) return;
    const q = query(collection(db, 'roomPresences'), where('towerId', '==', activeTowerId));
    const unsub = onSnapshot(q, (snap) => {
      const presences: Record<string, SteamGamePresence> = {};
      const people: typeof towerPeopleRef.current = [];
      snap.docs.forEach(d => {
        const data = d.data();
        if (!data.userId) return;
        people.push({ docId: d.id, userId: String(data.userId), roomId: String(data.roomId || '') });
        if (data.steamPresence) presences[data.userId] = data.steamPresence;
      });
      towerPeopleRef.current = people;
      setTowerPeopleKey([...new Set(people.map((p) => p.userId))].sort().join('|'));
      setSteamPresences(prev => ({ ...prev, ...presences }));
    });
    return () => unsub();
  }, [activeTowerId, setSteamPresences]);

  // Çöken ya da bağlantısı kopan kişinin kaydını odada kalanlardan biri siler;
  // nabız seyrek olduğu için dışarıdan bakanlar onu dakikalarca odada görmesin.
  useEffect(() => {
    if (!db || !activeRoomId || !activeTowerId) return;
    const firestore = db;
    const missing = new Map<string, number>();
    const check = () => {
      if (room.state !== ConnectionState.Connected) { missing.clear(); return; }
      const here = [room.localParticipant.identity, ...[...room.remoteParticipants.values()].map((p) => p.identity)].sort();
      const now = Date.now();
      const ghosts = towerPeopleRef.current.filter((p) => p.roomId === activeRoomId && !here.includes(p.userId));
      for (const id of [...missing.keys()]) if (!ghosts.some((g) => g.docId === id)) missing.delete(id);
      for (const ghost of ghosts) {
        const since = missing.get(ghost.docId) ?? now;
        missing.set(ghost.docId, since);
        // Silmeyi tek kişi yapar.
        if (now - since < GHOST_MS || here[0] !== room.localParticipant.identity) continue;
        missing.delete(ghost.docId);
        deleteDoc(doc(firestore, 'roomPresences', ghost.docId)).catch(() => {});
      }
    };
    const timer = window.setInterval(check, 10_000);
    return () => window.clearInterval(timer);
  }, [room, activeRoomId, activeTowerId]);

  // Komutanın bağladığı Steam profilleri: kullanıcı kendi profilini yazmasa da canlı oyun çekilir.
  useEffect(() => {
    if (!towerPeopleKey) return;
    let stop = false;
    const tick = async () => {
      try {
        const links = (await Promise.all(towerPeopleKey.split('|').map(async (userId) => {
          const steamId = String((await cachedSteamLink(userId))?.steamId || '');
          return steamId ? { userId, steamId } : null;
        }))).filter((row): row is { userId: string; steamId: string } => !!row);
        if (!links.length || stop) return;
        const presences = await getBatchSteamPresence(links.map((row) => row.steamId));
        if (stop) return;
        setSteamPresences((prev) => {
          const next = { ...prev };
          for (const link of links) {
            const presence = presences[link.steamId];
            if (presence) next[link.userId] = presence;
          }
          return next;
        });
      } catch (err) {
        console.error('Assigned Steam presence error:', err);
      }
    };
    tick();
    const timer = window.setInterval(tick, 30_000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [towerPeopleKey, setSteamPresences]);

  // Steam Game Presence polling for local user (Live from Firestore)
  const localSteamPresenceRef = useRef<SteamGamePresence | null>(null);
  /** Oda kaydına en son yazılan Steam bilgisi: aynısı yeniden yazılmaz. */
  const writtenSteamRef = useRef('');
  const [liveSteamId, setLiveSteamId] = useState<string>(userSettings?.steamId || '');
  const [liveShowSteam, setLiveShowSteam] = useState<boolean>(userSettings?.showSteamPresence !== false);

  useEffect(() => {
    const userId = session?.user?.id || session?.user?.email;
    if (!db || !userId || userId.startsWith('guest_')) return;
    const firestore = db;

    const unsub = onSnapshot(doc(firestore, 'users', userId), (snap) => {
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
    if (!db) return;
    const firestore = db;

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
            const signature = `${presenceId}|${steamSignature(presence)}`;
            if (writtenSteamRef.current !== signature) {
              writtenSteamRef.current = signature;
              updateDoc(doc(firestore, 'roomPresences', presenceId), { steamPresence: presence })
                .catch(() => { writtenSteamRef.current = ''; });
            }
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
  const visitIdRef = useRef<string | null>(null);
  const muteRef = useRef(isMicMuted);
  const deafenRef = useRef(isDeafened);
  muteRef.current = isMicMuted;
  deafenRef.current = isDeafened;
  /** Oda kaydına en son yazılan mikrofon/kulaklık durumu. */
  const writtenVoiceRef = useRef('');

  useEffect(() => {
    if (!db) return;
    const firestore = db;
    const userId = session?.user?.id || session?.user?.email || '';
    const nextId = activeRoomId && activeTowerId && session?.user && userId
      ? `${activeTowerId}_${activeRoomId}_${userId}`
      : null;

    const prevId = presenceIdRef.current;
    const prevVisit = visitIdRef.current;
    if (prevId && prevId !== nextId) {
      deleteDoc(doc(firestore, 'roomPresences', prevId)).catch(() => {});
    }
    if (prevVisit && prevId !== nextId) {
      closeVisit(prevVisit).catch(() => {});
      visitIdRef.current = null;
    }
    presenceIdRef.current = nextId;
    if (!nextId || !activeRoomId || !activeTowerId || !session?.user) return;

    const presenceRef = doc(firestore, 'roomPresences', nextId);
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
      writtenVoiceRef.current = `${nextId}|${muteRef.current}|${deafenRef.current}`;
      if (localSteamPresenceRef.current) {
        payload.steamPresence = localSteamPresenceRef.current;
        writtenSteamRef.current = `${nextId}|${steamSignature(localSteamPresenceRef.current)}`;
      }
      return setDoc(presenceRef, payload, { merge: true });
    };

    const gen = ++presenceGenRef.current;
    write().catch(console.error);
    openVisit({
      roomId: activeRoomId,
      towerId: activeTowerId,
      userId,
      name: session.user.nickname || session.user.name || 'Kullanıcı',
      photoURL: session.user.image || '',
    }).then((id) => {
      if (presenceGenRef.current === gen) visitIdRef.current = id;
      else closeVisit(id).catch(() => {});
    }).catch(() => {});

    const heartbeat = window.setInterval(() => {
      updateDoc(presenceRef, { lastSeen: serverTimestamp() }).catch(() => {
        write().catch(() => {});
      });
      const visitId = visitIdRef.current;
      if (visitId) touchVisit(visitId).catch(() => {});
    }, PRESENCE_HEARTBEAT_MS);

    const flush = () => {
      deleteDoc(doc(firestore, 'roomPresences', nextId)).catch(() => {});
      const visitId = visitIdRef.current;
      if (visitId) closeVisit(visitId).catch(() => {});
    };
    window.addEventListener('pagehide', flush);

    return () => {
      window.clearInterval(heartbeat);
      window.removeEventListener('pagehide', flush);
      const leavingId = nextId;
      const leavingVisit = visitIdRef.current;
      window.setTimeout(() => {
        if (presenceGenRef.current !== gen) return;
        if (presenceIdRef.current === leavingId) {
          deleteDoc(doc(firestore, 'roomPresences', leavingId)).catch(() => {});
        }
        if (leavingVisit && visitIdRef.current === leavingVisit) {
          closeVisit(leavingVisit).catch(() => {});
          visitIdRef.current = null;
        }
      }, 700);
    };
  }, [activeRoomId, activeTowerId, session?.user?.id, session?.user?.email, session?.user?.nickname, session?.user?.name, session?.user?.image]);

  // Art arda aç/kapa tek yazma olsun; değişmeyen durum hiç yazılmasın.
  useEffect(() => {
    if (!db) return;
    const firestore = db;
    const timer = window.setTimeout(() => {
      const presenceId = presenceIdRef.current;
      const signature = `${presenceId}|${isMicMuted}|${isDeafened}`;
      if (!presenceId || writtenVoiceRef.current === signature) return;
      writtenVoiceRef.current = signature;
      updateDoc(doc(firestore, 'roomPresences', presenceId), { isMuted: isMicMuted, isDeafened, lastSeen: serverTimestamp() })
        .catch(() => { writtenVoiceRef.current = ''; });
    }, 700);
    return () => window.clearTimeout(timer);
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
