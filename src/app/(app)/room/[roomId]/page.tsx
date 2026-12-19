'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { useParams, useSearchParams, useRouter } from 'next/navigation';
import {
  LiveKitRoom,
  useParticipants,
  useLocalParticipant,
  RoomAudioRenderer,
} from '@livekit/components-react';
import type { Participant } from 'livekit-client';
import { motion, AnimatePresence } from 'framer-motion';
import {
  collection, onSnapshot, query, where, doc, addDoc, serverTimestamp, orderBy, limit,
  getDoc, updateDoc, deleteDoc, getDocs, increment, setDoc, writeBatch, Timestamp
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { MessageAttachment, Room, RoomMessage, SteamGamePresence, Tower, TowerMember } from '@/types';
import { toast } from 'sonner';
import {
  Mic, MicOff, PhoneOff,
  MessageSquare, Shield, Settings,
  Headphones,
  HeadphoneOff,
  AlertCircle,
  Volume2, Minus, Plus,
  VolumeX,
  UserMinus,
  Sliders,
  Ban,
  UserX,
  Crown,
  CheckCircle,
  Clock,
  Sparkles,
  Info,
  LogOut,
  Trash2,
  Copy,
  CheckSquare,
  Check,
  X,
  Send,
  Monitor,
  Paperclip,
  Loader2,
} from 'lucide-react';
import { useVoiceGlobal } from '@/providers/VoiceProvider';
import { useLoading } from '@/providers/LoadingProvider';
import { updateUserSettings } from '@/lib/user';
import { KuleliWaveSilhouette } from '@/components/landing/KuleliWaveSilhouette';
import { UserAvatar, avatarById, avatarFor, ensureVisitAvatar, type AvatarPortrait } from '@/components/ui/UserAvatar';
import Link from 'next/link';
import { ConfirmLeaveModal } from '@/components/room/ConfirmLeaveModal';
import { RoomMusicPanel } from '@/components/room/RoomMusicPanel';
import { MusicCommandHint } from '@/components/room/MusicCommandHint';
import { useMusic } from '@/providers/MusicProvider';
import { parseMusicCommand } from '@/lib/music/parse-command';
import { MUSIC_BOT_ID } from '@/lib/music/types';
import { ParticipantContextMenu } from '@/components/room/ParticipantContextMenu';
import { useTower } from '@/providers/TowerProvider';
import Tooltip from '@/components/ui/Tooltip';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { playJoinSound, playLeaveSound } from '@/lib/audio';
import { isSuper, hasPermission, canManage, getRoleLabel, getRoleColor } from '@/lib/roles';
import type { TowerRole } from '@/types';

import { RoomBannedState } from '@/components/room/RoomBannedState';
import { MicPermissionBanner } from '@/components/room/MicPermissionBanner';
import { useRoomChat } from '@/providers/RoomChatProvider';
import { useOkeyPlusUi } from '@/providers/OkeyPlusProvider';
import { OkeyPlusGameLayer } from '@/components/games/OkeyPlusGameLayer';
import { LinkupGameLayer } from '@/components/games/LinkupGameLayer';
import { BlackjackGameLayer } from '@/components/games/BlackjackGameLayer';
import { GamesStore } from '@/components/games/GamesStore';
import { useServerGame } from '@/hooks/useServerGame';
import { useLinkupGame } from '@/hooks/useLinkupGame';
import { useBlackjackGame } from '@/hooks/useBlackjackGame';
import { useBatakGame } from '@/hooks/useBatakGame';
import { BatakGameLayer } from '@/components/games/BatakGameLayer';
import { matchOver } from '@/lib/games/okeyplus/engine';
import { AttachmentCard } from '@/components/messages/AttachmentCard';
import {
  attachmentKindLabel,
  formatBytes,
  isAllowedAttachment,
  kindFromMime,
  MAX_ATTACHMENTS_PER_MESSAGE,
} from '@/lib/messages/attachments';
import { purgeAttachments, uploadDirectAttachment } from '@/lib/messages/upload';

export default function RoomPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const { data: session, status } = useSession();
  const router = useRouter();

  const roomId = params.roomId as string;
  const isGuest = session?.user?.id?.startsWith('guest_') || session?.user?.isGuest || searchParams.get('guest') === 'true';
  const guestName = searchParams.get('name') || session?.user?.name || 'Misafir';

  const [token, setToken] = useState<string | null>(null);
  const [tokenRoomId, setTokenRoomId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [roomData, setRoomData] = useState<Partial<Room> | null>(null);
  const [towerData, setTowerData] = useState<Partial<Tower> | null>(null);
  const [isBanned, setIsBanned] = useState(false);
  const [isKicked, setIsKicked] = useState(false);
  const { setActiveTowerId } = useTower();
  const { showLoading, hideLoading } = useLoading();

  const [userMember, setUserMember] = useState<TowerMember | null>(null);

  const participantName = session?.user?.nickname || session?.user?.name || guestName || 'Kullanıcı';
  const participantId = session?.user?.id || session?.user?.email || `user_${Date.now()}`;

  const userEmail = session?.user?.email;
  const { activeRoomId, joinRoom } = useVoiceGlobal();

  // Token gelince odaya bağlan — her token ile yalnızca bir kez.
  // (Odadan ayrılınca activeRoomId null olur; bu sayfa hâlâ açıkken aynı
  // token ile tekrar bağlanmayı bu sayede engelleriz.)
  const joinedTokenRef = useRef<string | null>(null);
  useEffect(() => {
    if (token && tokenRoomId === roomId && activeRoomId !== roomId && joinedTokenRef.current !== token) {
      joinedTokenRef.current = token;
      joinRoom(roomId, token);
    }
  }, [token, tokenRoomId, roomId, activeRoomId, joinRoom]);

  // Kick durumunu real-time dinle
  useEffect(() => {
    if (!db || !roomId || !participantId) return;
    const kickDocRef = doc(db, 'roomKicks', `${roomId}_${participantId}`);
    return onSnapshot(kickDocRef, (snap) => {
      setIsKicked(snap.exists());
    });
  }, [roomId, participantId]);

  // Odaya bağlan
  const fetchedRoomIdRef = useRef<string | null>(null);


  useEffect(() => {
    if (status === 'unauthenticated' && !isGuest) {
      const currentUrl = encodeURIComponent(`/room/${roomId}`);
      router.replace(`/login?callbackUrl=${currentUrl}`);
      return;
    }

    if (status !== 'authenticated' && !isGuest) return;
    if (fetchedRoomIdRef.current === roomId) return;
    fetchedRoomIdRef.current = roomId;
    setToken(null);
    setTokenRoomId(null);
    setError('');
    setLoading(true);

    const fetchRoomAndToken = async () => {
      showLoading('Odaya bağlanılıyor...');
      try {
        if (!db) throw new Error('Firebase bağlantısı kullanılamıyor.');

        // Oda verisi ve token'ı paralel al
        const [roomSnap, tokenRes] = await Promise.all([
          getDocs(query(collection(db, 'rooms'), where('id', '==', roomId))),
          fetch('/api/livekit/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ roomName: roomId, participantName, participantId }),
          }),
        ]);

        // Oda verisi
        if (!roomSnap.empty) {
          const rData = roomSnap.docs[0].data();
          setRoomData(rData);

          if (rData.towerId) {
            setActiveTowerId(rData.towerId);

            // Tower verisi — bağlantıyı bekletmesin, arka planda gelsin
            getDocs(query(collection(db, 'towers'), where('id', '==', rData.towerId)))
              .then((towerSnap) => { if (!towerSnap.empty) setTowerData(towerSnap.docs[0].data()); })
              .catch((err) => console.warn('Kule verisi alınamadı:', err));

            // Üyelik durumu (ban kontrolü) — real-time dinle
            if (!isGuest) {
              const memberId = `${rData.towerId}_${participantId}`;
              onSnapshot(doc(db, 'towerMembers', memberId), (mSnap) => {
                if (mSnap.exists()) {
                  const mData = mSnap.data();
                  setUserMember(mData as TowerMember);
                  setIsBanned(mData.role === 'harbis' && !isSuper(userEmail));
                } else {
                  setUserMember(null);
                }
              });
            }
          }
        }

        // Token kontrolü
        if (!tokenRes.ok) {
          const resData = await tokenRes.json().catch(() => ({}));
          if (resData.isKicked) { setIsKicked(true); return; }
          if (resData.isBanned) { setIsBanned(true); return; }
          throw new Error(resData.error || 'Token alınamadı');
        }

        const data = await tokenRes.json();
        setTokenRoomId(roomId);
        setToken(data.token);
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : 'Odaya bağlanılamadı. Lütfen tekrar deneyin.');
      } finally {
        setLoading(false);
        hideLoading();
      }
    };

    fetchRoomAndToken();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, isGuest, roomId]);


  if (loading) return null; // We use the high-level LoadingProvider

  // Harbiş veya Odadan Kick edilmişse özel Ban & Af Talebi ekranını göster
  if (isBanned || isKicked) {
    return (
      <RoomBannedState
        roomId={roomId}
        roomName={roomData?.name || 'Sesli Oda'}
        towerId={towerData?.id || roomData?.towerId || ''}
        towerName={towerData?.name || 'Kule'}
        userId={participantId}
        userName={participantName}
        userEmail={userEmail || ''}
        userRole={userMember?.role || 'harbis'}
        isKickedFromRoom={isKicked && !isBanned}
        onRetry={() => {
          setIsBanned(false);
          setIsKicked(false);
          setError('');
          setLoading(true);
          window.location.reload();
        }}
      />
    );
  }

  if (error || !token) {
    return (
      <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24, textAlign: 'center' }}>
        <p style={{ color: 'var(--color-danger)', fontSize: 16 }}>{error || 'Bağlantı hatası'}</p>
        <button onClick={() => window.location.reload()} className="btn btn-primary">Tekrar Dene</button>
        <Link href="/lobby" className="btn btn-ghost">Lobiye Dön</Link>
      </div>
    );
  }

  return (
    <RoomInner
      roomId={roomId}
      participantName={participantName}
      participantId={participantId}
      isGuest={isGuest}
      roomData={roomData}
      towerData={towerData}
      userMember={userMember}
      setToken={setToken}
    />
  );
}

function RoomInner({
  roomId,
  participantName,
  participantId,
  isGuest,
  roomData,
  towerData,
  userMember,
  setToken,
}: {
  roomId: string;
  participantName: string;
  participantId: string;
  isGuest: boolean;
  roomData: Partial<Room> | null;
  towerData: Partial<Tower> | null;
  userMember: TowerMember | null;
  setToken: React.Dispatch<React.SetStateAction<string | null>>;
}) {
  const {
    participants, isMuted, setIsMuted, isDeafened, setIsDeafened,
    audioInputs, audioOutputs, refreshDevices, leaveRoom,
    micPermission, requestMicPermission,
    participantVolumes, setParticipantVolume,
    roomGain, setRoomGain,
    outputVolume, setOutputVolume,
    inputVolume, setInputVolume,
    selectedInputId, setSelectedInputId,
    selectedOutputId, setSelectedOutputId,
    noiseSuppression, setNoiseSuppression,
    steamPresences,
    isScreenSharing, startScreenShare, stopScreenShare,
  } = useVoiceGlobal();
  const { showLoading } = useLoading();
  const { data: session } = useSession();
  const router = useRouter();
  const [showDeviceSettings, setShowDeviceSettings] = useState(false);
  const [showConfirmLeave, setShowConfirmLeave] = useState(false);
  const { showChat } = useRoomChat();
  const deviceSettingsRef = useRef<HTMLDivElement>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);
  const prevParticipantsRef = useRef<string[]>([]);

  useEffect(() => {
    refreshDevices();
  }, [refreshDevices]);

  // Kule üyeleri listesi (roller ve ceza durumları için)
  const [towerMembers, setTowerMembers] = useState<TowerMember[]>([]);

  useEffect(() => {
    if (!db || !towerData?.id) return;
    const q = query(collection(db, 'towerMembers'), where('towerId', '==', towerData.id));
    const unsub = onSnapshot(q, (snap) => {
      const members = snap.docs.map(d => ({ id: d.id, ...d.data() } as TowerMember));
      setTowerMembers(members);
    });
    return () => unsub();
  }, [towerData?.id]);

  // Sağ tık context menu state
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; participant: Participant } | null>(null);

  // Mikrofon izni uyarı banner göster mi?
  const showMicBanner = micPermission === 'denied';

  // Sound notifications (sadece katılımcı listesi değiştiğinde)
  useEffect(() => {
    const currentIds = participants.map(p => p.identity);
    const prevIds = prevParticipantsRef.current;
    if (prevIds.length > 0) {
      const joined = currentIds.filter(id => !prevIds.includes(id) && id !== participantId);
      if (joined.length > 0) playJoinSound();
      const left = prevIds.filter(id => !currentIds.includes(id) && id !== participantId);
      if (left.length > 0) playLeaveSound();
    }
    prevParticipantsRef.current = currentIds;
  }, [participants.map(p => p.identity).join(','), participantId]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (deviceSettingsRef.current && !deviceSettingsRef.current.contains(event.target as Node)) {
        setShowDeviceSettings(false);
      }
      if (contextMenuRef.current && !contextMenuRef.current.contains(event.target as Node)) {
        setContextMenu(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const toggleMute = () => {
    if (userMember?.role === 'sefil' && !isSuper(session?.user?.email)) return;
    setIsMuted(!isMuted);
  };

  const confirmLeave = () => {
    setShowConfirmLeave(false);
    showLoading('Odadan Ayrılıyor...', { hideOnRouteChange: true });
    leaveRoom();
    setToken(null);
    const towerId = towerData?.id || roomData?.towerId;
    const target = towerId ? `/tower/${towerId}` : '/lobby';
    router.push(target);
  };

  // Admin kick işlemi (Odadan at)
  // Admin kick işlemi (Odadan at)
  const kickParticipant = useCallback(async (identity: string) => {
    if (!db || !towerData?.id) return;
    try {
      const res = await fetch('/api/livekit/kick', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomName: roomId, participantIdentity: identity, towerId: towerData.id }),
      });
      if (res.ok) {
        // Firestore'a kick kaydı yaz (tekrar girişi engellemek ve af mekanizması için)
        try {
          const kickDocRef = doc(db, 'roomKicks', `${roomId}_${identity}`);
          await setDoc(kickDocRef, {
            id: `${roomId}_${identity}`,
            roomId,
            roomName: roomData?.name || 'Sesli Oda',
            towerId: towerData.id,
            towerName: towerData.name || 'Kule',
            userId: identity,
            kickedBy: session?.user?.id || session?.user?.email || '',
            kickedByName: session?.user?.nickname || session?.user?.name || 'Yetkili',
            kickedAt: serverTimestamp(),
          }, { merge: true });
        } catch (dbErr) {
          console.warn('Room kick record error:', dbErr);
        }

        toast.success('Kullanıcı odadan atıldı.');
      } else {
        const err = await res.json();
        toast.error(err.error || 'Kullanıcı atılamadı.');
      }
    } catch {
      toast.error('Bir hata oluştu.');
    }
    setContextMenu(null);
  }, [roomId, towerData, roomData, session]);

  // Rol / Ceza Güncelleme (Sefil / Harbiş / Ceza Kaldır)
  const handlePunish = useCallback(async (targetUserId: string, newRole: TowerRole, durationHours: number | null = null) => {
    if (!db || !towerData?.id) return;
    try {
      const memberId = `${towerData.id}_${targetUserId}`;
      const memberRef = doc(db, 'towerMembers', memberId);
      const memberSnap = await getDoc(memberRef);

      if (!memberSnap.exists()) {
        toast.error('Kullanıcı kule üyesi olarak bulunamadı.');
        return;
      }

      const mData = memberSnap.data() as TowerMember;
      const updates: Partial<TowerMember> = { role: newRole };

      if (newRole === 'sefil' || newRole === 'harbis') {
        updates.originalRole = mData.role === 'sefil' || mData.role === 'harbis' ? mData.originalRole : mData.role;
        if (durationHours) {
          const end = new Date();
          end.setHours(end.getHours() + durationHours);
          updates.punishmentEnd = Timestamp.fromDate(end);
        } else {
          updates.punishmentEnd = null;
        }
      } else {
        updates.originalRole = newRole;
        updates.punishmentEnd = null;
      }

      await updateDoc(memberRef, updates);

      // Harbiş rolü verilmişse anında odadan da at
      if (newRole === 'harbis') {
        await kickParticipant(targetUserId);
      } else if (newRole !== 'sefil') {
        // Ceza kaldırıldığında kick kaydını ve af talebini de temizle
        deleteDoc(doc(db, 'roomKicks', `${roomId}_${targetUserId}`)).catch(() => { });
        deleteDoc(doc(db, 'amnestyRequests', `amnesty_${towerData.id}_${targetUserId}`)).catch(() => { });
      }

      if (newRole === 'sefil') {
        toast.success('Kullanıcıya Sefil (Susturma) cezası verildi.');
      } else if (newRole === 'harbis') {
        toast.success('Kullanıcıya Harbiş (Oda Yasağı) cezası verildi ve odadan atıldı.');
      } else {
        toast.success('Ceza kaldırıldı, rol eski haline getirildi.');
      }
    } catch (e) {
      console.error('Ceza işlemi hatası:', e);
      toast.error('Ceza işlemi uygulanamadı.');
    }
    setContextMenu(null);
  }, [towerData, roomId, kickParticipant]);

  // Kuleden Tamamen Atma (Ban / Kick from Tower)
  const handleRemoveFromTower = useCallback(async (targetUserId: string) => {
    if (!db || !towerData?.id) return;
    try {
      const memberId = `${towerData.id}_${targetUserId}`;
      await deleteDoc(doc(db, 'towerMembers', memberId));

      const qT = query(collection(db, 'towers'), where('id', '==', towerData.id));
      const tSnap = await getDocs(qT);
      if (!tSnap.empty) {
        await updateDoc(tSnap.docs[0].ref, { memberCount: increment(-1) });
      }

      // Odadan da at
      await kickParticipant(targetUserId);
      toast.success('Kullanıcı kuleden çıkarıldı.');
    } catch (e) {
      console.error('Kuleden çıkarma hatası:', e);
      toast.error('Kullanıcı kuleden çıkarılamadı.');
    }
    setContextMenu(null);
  }, [towerData, kickParticipant]);

  const [presenceAvatars, setPresenceAvatars] = useState<Record<string, string>>({});
  const myId = session?.user?.id || session?.user?.email || participantId || '';
  const [myVisitId, setMyVisitId] = useState('');

  useEffect(() => {
    if (!myId) return;
    const visitId = ensureVisitAvatar(roomId, myId);
    const frameId = window.requestAnimationFrame(() => setMyVisitId(visitId));
    return () => window.cancelAnimationFrame(frameId);
  }, [roomId, myId]);

  useEffect(() => {
    if (!db) return;

    const q = query(collection(db, 'roomPresences'), where('roomId', '==', roomId));
    const unsub = onSnapshot(q, (snap) => {
      const next: Record<string, string> = {};
      snap.docs.forEach((d) => {
        const data = d.data();
        if (data.userId && data.avatarId) next[String(data.userId)] = String(data.avatarId);
      });
      setPresenceAvatars(next);
    });
    return () => unsub();
  }, [roomId]);

  const portraitFor = (identity: string, isLocal?: boolean) => {
    if ((isLocal || identity === myId) && myVisitId) return avatarById(myVisitId);
    const published = presenceAvatars[identity];
    return published ? avatarById(published) : avatarFor(identity);
  };

  const roomPortraits = Object.fromEntries(
    participants.map((p) => [p.identity, portraitFor(p.identity, p.isLocal)])
  );

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      {/* Üst bar (oda sekmeleri, oynanan oyun, katılımcı, paylaş, sohbet) uygulama
          düzeninde RoomTabsStrip + RoomTopBarTools tarafından çizilir. */}

      <div style={{ flex: 1, overflow: 'hidden', display: 'flex' }}>
        <div className="room-stage">
          <div className="room-stage-scroll">
          <KuleliWaveSilhouette />

          {/* Vurgulu & Ortalanmış Mikrofon İzni Hero Kartı */}
          <MicPermissionBanner
            micPermission={micPermission}
            onRequestPermission={requestMicPermission}
            onRefreshDevices={refreshDevices}
          />

          <RoomMusicPanel />

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 12, alignContent: 'start' }}>
            {participants.map((participant) => (
              <ParticipantTile
                key={participant.identity}
                participant={participant}
                portrait={roomPortraits[participant.identity]}
                currentVolume={participantVolumes[participant.identity] ?? 100}
                steamPresence={steamPresences[participant.identity]}
                onContextMenu={(e, p) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setContextMenu({ x: e.clientX, y: e.clientY, participant: p });
                }}
              />
            ))}
          </div>
          </div>
          <MusicCommandHint />
          <OkeyPlusGameLayerWrapper roomId={roomId} />
        </div>
        {showChat && (
          <div className="room-chat-panel">
            <RoomChat
              roomId={roomId}
              participantName={participantName}
              userRole={userMember?.role}
              userEmail={session?.user?.email}
              userId={session?.user?.id || session?.user?.email}
              portraits={roomPortraits}
            />
          </div>
        )}
      </div>

      <div className="room-dock">
        <div className="room-device">
          <Tooltip content={isMuted ? 'Mikrofonu aç' : 'Mikrofonu kapat'} position="top">
            <button onClick={toggleMute} className={`btn btn-icon ${isMuted ? 'btn-danger' : 'btn-ghost'}`} style={{ width: 44, height: 44 }}>
              {isMuted ? <MicOff size={18} color="var(--color-danger)" /> : <Mic size={18} />}
            </button>
          </Tooltip>
          <span className="room-device-copy">
            <em>Mikrofon</em>
            <b title={activeDeviceLabel(audioInputs, selectedInputId)}>{activeDeviceLabel(audioInputs, selectedInputId)}</b>
          </span>
        </div>
        <div className="room-device">
          <Tooltip content={isDeafened ? 'Sesi aç' : 'Sesi kapat'} position="top">
            <button onClick={() => setIsDeafened(!isDeafened)} className={`btn btn-icon ${isDeafened ? 'btn-danger' : 'btn-ghost'}`} style={{ width: 44, height: 44 }}>
              {isDeafened ? <HeadphoneOff size={18} color="var(--color-danger)" /> : <Headphones size={18} />}
            </button>
          </Tooltip>
          <span className="room-device-copy">
            <em>Ses çıkışı</em>
            <b title={activeDeviceLabel(audioOutputs, selectedOutputId)}>{activeDeviceLabel(audioOutputs, selectedOutputId)}</b>
          </span>
        </div>

        <div
          style={{ display: 'flex', alignItems: 'center', gap: 4, height: 44, padding: '0 6px', borderRadius: 12, border: '1px solid var(--border-subtle)', background: 'var(--bg-elevated)' }}
          title="Odadaki herkesin sesi, aynı oranda"
        >
          <button
            type="button"
            className="btn btn-icon btn-ghost"
            style={{ width: 32, height: 32 }}
            aria-label="Herkesin sesini kıs"
            onClick={() => setRoomGain(roomGain - 10)}
          >
            <Minus size={16} />
          </button>
          <Volume2 size={15} color="var(--text-secondary)" />
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={roomGain}
            aria-label="Odadaki herkesin sesi"
            onChange={(e) => setRoomGain(Number(e.target.value))}
            style={{ width: 96, accentColor: 'var(--accent-primary)', cursor: 'pointer' }}
          />
          <span style={{ minWidth: 36, fontSize: 12, fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: 'var(--text-secondary)', textAlign: 'right' }}>{roomGain}%</span>
          <button
            type="button"
            className="btn btn-icon btn-ghost"
            style={{ width: 32, height: 32 }}
            aria-label="Herkesin sesini aç"
            onClick={() => setRoomGain(roomGain + 10)}
          >
            <Plus size={16} />
          </button>
        </div>

        {/* Ekran Paylaşımı Butonu */}
        <Tooltip content={isScreenSharing ? 'Paylaşımı durdur' : 'Ekran paylaş'} position="top">
          <button
            onClick={isScreenSharing ? stopScreenShare : startScreenShare}
            className="btn btn-icon btn-ghost"
            style={{
              width: 44,
              height: 44,
              position: 'relative',
              background: isScreenSharing ? 'rgba(239,68,68,0.15)' : undefined,
              border: isScreenSharing ? '1px solid rgba(239,68,68,0.4)' : undefined,
            }}
          >
            <Monitor size={18} color={isScreenSharing ? '#ef4444' : undefined} />
            {isScreenSharing && (
              <span style={{
                position: 'absolute',
                top: 6,
                right: 6,
                width: 7,
                height: 7,
                borderRadius: '50%',
                background: '#ef4444',
                boxShadow: '0 0 6px rgba(239,68,68,0.8)',
                animation: 'amberPulse 1.5s infinite',
              }} />
            )}
          </button>
        </Tooltip>

        <Tooltip content="Odadan ayrıl" position="top">
          <button onClick={() => setShowConfirmLeave(true)} className="btn btn-icon btn-danger" aria-label="Odadan ayrıl" style={{ width: 44, height: 44 }}>
            <PhoneOff size={16} />
          </button>
        </Tooltip>

        <div ref={deviceSettingsRef} style={{ position: 'relative' }}>
          <button onClick={() => { setShowDeviceSettings(!showDeviceSettings); if (!showDeviceSettings) refreshDevices(); }} className="btn btn-icon btn-ghost" style={{ width: 44, height: 44 }}><Settings size={18} /></button>
          <AnimatePresence>
            {showDeviceSettings && (
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }} style={{ position: 'absolute', bottom: 'calc(100% + 12px)', right: 0, width: 340, background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: 24, padding: 24, boxShadow: '0 20px 40px rgba(0,0,0,0.6)', zIndex: 200 }}>
                <div style={{ display: 'grid', gap: 18 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                    <Sliders size={14} color="var(--accent-primary)" />
                    <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5 }}>Ses Ayarları</span>
                    {micPermission === 'denied' && (
                      <span style={{ marginLeft: 'auto', fontSize: 11, color: '#ef4444', display: 'flex', alignItems: 'center', gap: 4 }}>
                        <AlertCircle size={11} /> İzin yok
                      </span>
                    )}
                  </div>
                  <CustomSelect
                    label="Giriş Cihazı"
                    value={selectedInputId || (audioInputs.length > 0 ? audioInputs[0].deviceId : '')}
                    onChange={setSelectedInputId}
                    options={audioInputs.map(d => ({ value: d.deviceId, label: d.label || 'Bilinmeyen Cihaz' }))}
                  />
                  <CustomSelect
                    label="Çıkış Cihazı"
                    value={selectedOutputId || (audioOutputs.length > 0 ? audioOutputs[0].deviceId : '')}
                    onChange={setSelectedOutputId}
                    options={audioOutputs.map(d => ({ value: d.deviceId, label: d.label || 'Bilinmeyen Cihaz' }))}
                  />
                  {/* Giriş Ses Seviyesi */}
                  <div>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: 'var(--text-muted)', marginBottom: 10, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                      <Mic size={12} /> Giriş Ses Seviyesi — {inputVolume}%
                    </label>
                    <input
                      type="range" min={0} max={100} value={inputVolume}
                      onChange={e => setInputVolume(Number(e.target.value))}
                      style={{ width: '100%', accentColor: 'var(--accent-primary)', outline: 'none', cursor: 'pointer' }}
                    />
                  </div>
                  {/* Çıkış Ses Seviyesi */}
                  <div>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: 'var(--text-muted)', marginBottom: 10, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                      <Volume2 size={12} /> Çıkış Ses Seviyesi — {outputVolume}%
                    </label>
                    <input
                      type="range" min={0} max={100} value={outputVolume}
                      onChange={e => setOutputVolume(Number(e.target.value))}
                      style={{ width: '100%', accentColor: 'var(--accent-primary)', outline: 'none', cursor: 'pointer' }}
                    />
                  </div>
                  {/* Gürültü Bastırma */}
                  <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', userSelect: 'none' }}>
                    <div
                      onClick={() => setNoiseSuppression(!noiseSuppression)}
                      style={{
                        width: 36, height: 20, borderRadius: 10,
                        background: noiseSuppression ? 'var(--accent-primary)' : 'var(--bg-elevated)',
                        border: '1px solid var(--border-default)',
                        position: 'relative', cursor: 'pointer', transition: 'background 0.2s',
                        flexShrink: 0,
                      }}
                    >
                      <div style={{
                        position: 'absolute', top: 2, left: noiseSuppression ? 16 : 2,
                        width: 14, height: 14, borderRadius: '50%',
                        background: '#fff', transition: 'left 0.2s',
                      }} />
                    </div>
                    <span style={{ fontSize: 13, color: 'var(--text-secondary)', fontWeight: 500 }}>Gürültü Bastırma</span>
                  </label>
                  {micPermission === 'denied' && (
                    <button
                      onClick={async () => {
                        const ok = await requestMicPermission();
                        if (ok) { toast.success('Mikrofon izni alındı!'); setShowDeviceSettings(false); }
                        else toast.error('Mikrofon izni reddedildi.');
                      }}
                      style={{ width: '100%', padding: '10px 16px', background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 12, color: '#ef4444', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
                    >
                      <AlertCircle size={14} style={{ display: 'inline', marginRight: 6, verticalAlign: 'middle' }} />
                      Mikrofon İzni Ver
                    </button>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      <AnimatePresence>
        {showConfirmLeave && (
          <ConfirmLeaveModal
            onConfirm={confirmLeave}
            onCancel={() => setShowConfirmLeave(false)}
          />
        )}
      </AnimatePresence>

      {/* Sağ Tık Context Menüsü */}
      <AnimatePresence>
        {contextMenu && (
          <ParticipantContextMenu
            menuRef={contextMenuRef}
            x={contextMenu.x}
            y={contextMenu.y}
            participant={contextMenu.participant}
            targetMember={towerMembers.find(m => m.userId === contextMenu.participant.identity) || null}
            currentUserMember={userMember}
            currentUserEmail={session?.user?.email}
            currentVolume={participantVolumes[contextMenu.participant.identity] ?? 100}
            portrait={roomPortraits[contextMenu.participant.identity]}
            steamPresence={steamPresences[contextMenu.participant.identity] || null}
            onVolumeChange={(vol) => setParticipantVolume(contextMenu.participant.identity, vol)}
            onKick={() => kickParticipant(contextMenu.participant.identity)}
            onPunish={(role, hours) => handlePunish(contextMenu.participant.identity, role, hours)}
            onRemoveFromTower={() => handleRemoveFromTower(contextMenu.participant.identity)}
            onClose={() => setContextMenu(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

function ParticipantTile({ participant, portrait, currentVolume, steamPresence, onContextMenu }: {
  participant: Participant;
  portrait?: import('@/components/ui/UserAvatar').AvatarPortrait;
  currentVolume: number;
  steamPresence?: SteamGamePresence;
  onContextMenu: (e: React.MouseEvent, p: Participant) => void;
}) {
  const isSpeaking = participant.isSpeaking;
  const isMuted = !participant.isMicrophoneEnabled;
  const isLocal = participant.isLocal;
  const isScreenSharing = participant.isScreenShareEnabled;
  const isPlaying = steamPresence?.isPlaying && !!steamPresence.gameName;

  return (
    <div
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onContextMenu(e, participant);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onContextMenu(e, participant);
      }}
      style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '16px 12px',
        borderRadius: 14, background: 'var(--bg-elevated)',
        border: isSpeaking ? '2px solid var(--accent-primary)' : isScreenSharing ? '2px solid rgba(245,158,11,0.5)' : '2px solid var(--border-subtle)',
        cursor: 'pointer',
        userSelect: 'none',
        transition: 'border-color 0.15s, transform 0.15s, box-shadow 0.15s',
      }}
      className="participant-tile"
    >
      <div style={{ position: 'relative', marginBottom: 10 }}>
        <div style={{ width: 68, height: 68, borderRadius: '50%', overflow: 'hidden', display: 'flex' }}>
          <UserAvatar seed={participant.identity || participant.name || '?'} portrait={portrait} size={68} />
        </div>
        {isScreenSharing && (
          <div style={{ position: 'absolute', top: -4, left: -4, width: 20, height: 20, borderRadius: '50%', background: '#f59e0b', border: '2px solid var(--bg-elevated)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 0 8px rgba(245,158,11,0.6)' }}>
            <Monitor size={10} color="#0c0a09" />
          </div>
        )}
        {isMuted && <div style={{ position: 'absolute', bottom: -2, right: -2, width: 18, height: 18, borderRadius: '50%', background: 'var(--color-danger)', border: '2px solid var(--bg-elevated)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><MicOff size={10} color="#fff" /></div>}
        {/* Kişiye özel ses seviyesi göstergesi */}
        {!isLocal && currentVolume !== 100 && (
          <div style={{ position: 'absolute', top: -4, right: -4, width: 18, height: 18, borderRadius: '50%', background: currentVolume === 0 ? 'var(--color-danger)' : 'var(--color-info)', border: '2px solid var(--bg-elevated)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {currentVolume === 0 ? <VolumeX size={9} color="#fff" /> : <Volume2 size={9} color="#fff" />}
          </div>
        )}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', maxWidth: '100%', overflow: 'hidden' }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: isSpeaking ? 'var(--accent-primary)' : 'var(--text-primary)', textAlign: 'center', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '100%' }}>
          {participant.name || participant.identity}
        </span>
        {isScreenSharing && (
          <span style={{
            fontSize: 10,
            fontWeight: 700,
            color: '#f59e0b',
            background: 'rgba(245,158,11,0.15)',
            border: '1px solid rgba(245,158,11,0.3)',
            padding: '1px 6px',
            borderRadius: 6,
            display: 'flex',
            alignItems: 'center',
            gap: 3,
            marginTop: 2,
          }}>
            <Monitor size={10} /> Ekran
          </span>
        )}
        {isPlaying && (
          <span style={{
            fontSize: 10.5,
            fontWeight: 700,
            color: '#10B981',
            textAlign: 'center',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            maxWidth: '100%',
            marginTop: 2,
          }}>
            🎮 {steamPresence.gameName}{steamPresence.stateMessage ? ` (${steamPresence.stateMessage})` : ''}
          </span>
        )}
        {isLocal && <span style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>Sen</span>}
      </div>
    </div>
  );
}



function activeDeviceLabel(devices: MediaDeviceInfo[], selectedId: string) {
  const id = selectedId || devices[0]?.deviceId || '';
  const found = devices.find((device) => device.deviceId === id);
  const label = found?.label?.trim();
  if (!label) return 'Varsayılan cihaz';
  return label.replace(/\s*\(Default\)\s*$/i, '').replace(/\s*Varsayılan\s*-\s*/i, '').trim();
}

function linkifyText(text: string, keyPrefix: string) {
  const re = /((https?:\/\/|www\.)[^\s<]+)/gi;
  const nodes: React.ReactNode[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  let n = 0;
  while ((match = re.exec(text))) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    let url = match[1];
    let trail = '';
    while (/[.,!?;:)\]}>]$/.test(url)) {
      trail = url.slice(-1) + trail;
      url = url.slice(0, -1);
    }
    const href = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    nodes.push(
      <a
        key={`${keyPrefix}-link-${n++}`}
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="room-msg-link"
        onClick={(e) => e.stopPropagation()}
      >
        {url}
      </a>
    );
    if (trail) nodes.push(trail);
    last = match.index + match[0].length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes.length ? nodes : [text];
}

function formatChatContent(content: string) {
  const parts = content.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={i} className="music-chat-code">{part.slice(1, -1)}</code>;
    }
    return <React.Fragment key={i}>{linkifyText(part, String(i))}</React.Fragment>;
  });
}

function sameCalendarDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function messageDate(createdAt: RoomMessage['createdAt']): Date | null {
  return createdAt?.toDate ? createdAt.toDate() : null;
}

function messageClock(createdAt: RoomMessage['createdAt']): string {
  const date = messageDate(createdAt);
  return date ? date.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : '';
}

function messageDayKey(createdAt: RoomMessage['createdAt']): string {
  const date = messageDate(createdAt);
  return date ? `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}` : '';
}

function messageDayLabel(createdAt: RoomMessage['createdAt']): string {
  const date = messageDate(createdAt);
  if (!date) return '';
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (sameCalendarDay(date, today)) return 'Bugün';
  if (sameCalendarDay(date, yesterday)) return 'Dün';
  return date.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });
}

function isGroupedWith(prev: RoomMessage | undefined, msg: RoomMessage) {
  if (!prev) return false;
  if (prev.senderId !== msg.senderId || prev.senderName !== msg.senderName) return false;
  const a = messageDate(prev.createdAt)?.getTime() || 0;
  const b = messageDate(msg.createdAt)?.getTime() || 0;
  return Math.abs(b - a) < 5 * 60 * 1000;
}

function RoomChat({
  roomId,
  participantName,
  userRole,
  userEmail,
  userId,
  portraits,
}: {
  roomId: string;
  participantName: string;
  userRole?: TowerRole;
  userEmail?: string | null;
  userId?: string | null;
  portraits: Record<string, AvatarPortrait>;
}) {
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [upload, setUpload] = useState<{ name: string; kind: string; preview?: string; index: number; total: number; pct: number } | null>(null);
  const [pending, setPending] = useState<{ id: string; file: File; preview?: string }[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [copyMenu, setCopyMenu] = useState<{ x: number; y: number; text: string } | null>(null);

  useEffect(() => {
    if (!copyMenu) return;
    const close = () => setCopyMenu(null);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('click', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [copyMenu]);
  const bottomRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  const { sendCommand } = useMusic();

  // Silme & Çoklu Seçim Durumu
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedMsgIds, setSelectedMsgIds] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);

  const canDeleteAny = hasPermission(userRole || 'cadet', 'delete_messages', userEmail);

  useEffect(() => {
    if (!db) return;

    const q = query(collection(db, 'rooms', roomId, 'messages'), orderBy('createdAt', 'asc'), limit(100));
    return onSnapshot(q, (snap) => {
      setMessages(snap.docs.map(d => ({ id: d.id, ...d.data() } as RoomMessage)));
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    });
  }, [roomId]);

  useEffect(() => () => {
    pendingRef.current.forEach((p) => p.preview && URL.revokeObjectURL(p.preview));
  }, []);

  const addFiles = (list: FileList | File[]) => {
    const incoming = Array.from(list);
    const next = [...pending];
    for (const file of incoming) {
      if (next.length >= MAX_ATTACHMENTS_PER_MESSAGE) {
        toast.error(`En fazla ${MAX_ATTACHMENTS_PER_MESSAGE} dosya.`);
        break;
      }
      const err = isAllowedAttachment(file);
      if (err) {
        toast.error(`${file.name}: ${err}`);
        continue;
      }
      const kind = kindFromMime(file.type, file.name);
      next.push({
        id: `${file.name}-${file.size}-${file.lastModified}`,
        file,
        preview: kind === 'image' || kind === 'video' ? URL.createObjectURL(file) : undefined,
      });
    }
    setPending(next);
  };

  const removePending = (id: string) => {
    setPending((prev) => {
      const hit = prev.find((p) => p.id === id);
      if (hit?.preview) URL.revokeObjectURL(hit.preview);
      return prev.filter((p) => p.id !== id);
    });
  };

  const sendMessage = async () => {
    const text = input.trim();
    if ((!text && pending.length === 0) || sending) return;
    if (!db) {
      toast.error('Firebase bağlantısı kullanılamıyor.');
      return;
    }
    setSending(true);
    try {
      const attachments: MessageAttachment[] = [];
      for (let i = 0; i < pending.length; i++) {
        const item = pending[i];
        const kind = kindFromMime(item.file.type, item.file.name) || 'file';
        setUpload({
          name: item.file.name,
          kind,
          preview: item.preview,
          index: i + 1,
          total: pending.length,
          pct: 4,
        });
        attachments.push(await uploadDirectAttachment({ roomId }, item.file, (pct) => {
          setUpload((prev) => prev ? { ...prev, pct } : prev);
        }));
      }
      if (attachments.length) setUpload((prev) => prev ? { ...prev, pct: 100, name: 'Sohbete ekleniyor…' } : prev);
      if (attachments.length) {
        const posted = await fetch('/api/messages/post', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            roomId,
            content: text,
            attachments,
            senderName: participantName,
          }),
        });
        const postedBody = await posted.json().catch(() => ({}));
        if (!posted.ok) throw new Error(postedBody.error || 'Mesaj kaydedilemedi.');
      } else {
        await addDoc(collection(db, 'rooms', roomId, 'messages'), {
          roomId,
          senderId: userId || '',
          senderEmail: userEmail || '',
          senderName: participantName,
          content: text,
          createdAt: serverTimestamp(),
          type: 'text',
        });
      }
      setInput('');
      pending.forEach((p) => p.preview && URL.revokeObjectURL(p.preview));
      setPending([]);
      if (text && parseMusicCommand(text)) {
        const result = await sendCommand(text);
        if (!result.ok && result.error) toast.error(result.error);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Mesaj gönderilemedi.');
    } finally {
      setUpload(null);
      setSending(false);
    }
  };

  // Tekli Mesaj Silme
  const handleDeleteSingle = async (msgId: string) => {
    if (!db) return;

    try {
      const msg = messages.find((item) => item.id === msgId);
      await deleteDoc(doc(db, 'rooms', roomId, 'messages', msgId));
      if (msg?.attachments?.length) await purgeAttachments({ roomId }, msg.attachments);
      toast.success('Mesaj silindi.');
    } catch (err) {
      console.error('Mesaj silinemedi:', err);
      toast.error('Mesaj silinirken hata oluştu.');
    }
  };

  // Çoklu Mesaj Silme (Batch)
  const handleDeleteSelected = async () => {
    if (selectedMsgIds.length === 0 || deleting) return;
    const firestore = db;
    if (!firestore) return;

    setDeleting(true);
    try {
      const files = messages
        .filter((msg) => selectedMsgIds.includes(msg.id))
        .flatMap((msg) => msg.attachments || []);
      const batch = writeBatch(firestore);
      selectedMsgIds.forEach((id) => {
        batch.delete(doc(firestore, 'rooms', roomId, 'messages', id));
      });
      await batch.commit();
      if (files.length) await purgeAttachments({ roomId }, files);
      toast.success(`${selectedMsgIds.length} mesaj silindi.`);
      setSelectedMsgIds([]);
      setSelectionMode(false);
    } catch (err) {
      console.error('Mesajlar silinemedi:', err);
      toast.error('Mesajlar silinemedi.');
    } finally {
      setDeleting(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedMsgIds(prev =>
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const selectAll = () => {
    if (selectedMsgIds.length === messages.length) {
      setSelectedMsgIds([]);
    } else {
      setSelectedMsgIds(messages.map(m => m.id));
    }
  };

  const canSend = (input.trim() || pending.length > 0) && !sending;

  return (
    <div
      className={`room-chat ${dragOver ? 'is-drop' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
      }}
    >
      <div className="room-chat-head">
        <div className="room-chat-head-title">
          <MessageSquare size={15} color="var(--accent-primary)" />
          <div>
            <strong>Sohbet</strong>
            <span>{messages.length} mesaj · görüntü, video, PDF · 30 MB</span>
          </div>
        </div>

        {canDeleteAny && (
          <button
            onClick={() => {
              setSelectionMode(!selectionMode);
              setSelectedMsgIds([]);
            }}
            className={`btn btn-sm ${selectionMode ? 'btn-secondary' : 'btn-ghost'}`}
            style={{ fontSize: 11, padding: '3px 8px', display: 'flex', alignItems: 'center', gap: 4 }}
          >
            {selectionMode ? <X size={12} /> : <CheckSquare size={12} />}
            <span>{selectionMode ? 'İptal' : 'Yönet'}</span>
          </button>
        )}
      </div>

      {/* Çoklu Silme Barı */}
      {selectionMode && (
        <div style={{
          padding: '6px 12px',
          background: 'rgba(239, 68, 68, 0.08)',
          borderBottom: '1px solid rgba(239, 68, 68, 0.2)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          zIndex: 10
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-primary)' }}>
              {selectedMsgIds.length} seçildi
            </span>
            <button
              onClick={selectAll}
              className="btn btn-ghost btn-sm"
              style={{ fontSize: 10.5, padding: '2px 4px' }}
            >
              {selectedMsgIds.length === messages.length ? 'Temizle' : 'Tümü'}
            </button>
          </div>

          <button
            onClick={handleDeleteSelected}
            disabled={selectedMsgIds.length === 0 || deleting}
            className="btn btn-danger btn-sm"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              padding: '3px 8px',
              fontSize: 11,
              fontWeight: 700,
              opacity: selectedMsgIds.length === 0 ? 0.5 : 1
            }}
          >
            <Trash2 size={12} />
            <span>Sil ({selectedMsgIds.length})</span>
          </button>
        </div>
      )}

      <div className="room-chat-scroll">
        {messages.map((msg, i) => {
          const prev = messages[i - 1];
          const isBot = msg.senderId === MUSIC_BOT_ID || msg.type === 'system';
          const isMe = !isBot && (msg.senderId === userId || msg.senderName === participantName);
          const isSelected = selectedMsgIds.includes(msg.id);
          const canDeleteThis = canDeleteAny || isMe;
          const grouped = !isBot && isGroupedWith(prev, msg);
          const day = messageDayKey(msg.createdAt);
          const showDay = Boolean(day && day !== messageDayKey(prev?.createdAt));

          return (
            <React.Fragment key={msg.id}>
              {showDay && <div className="room-chat-day">{messageDayLabel(msg.createdAt)}</div>}
              <article
                className={`room-msg ${isMe ? 'own' : ''} ${isBot ? 'bot' : ''} ${grouped ? 'grouped' : ''} ${isSelected ? 'selected' : ''} ${selectionMode ? 'picking' : ''}`}
                onClick={() => { if (selectionMode) toggleSelect(msg.id); }}
                onContextMenu={(e) => {
                  if (selectionMode || !msg.content?.trim()) return;
                  e.preventDefault();
                  setCopyMenu({ x: e.clientX, y: e.clientY, text: msg.content });
                }}
              >
                {selectionMode && (
                  <span className={`room-msg-check ${isSelected ? 'on' : ''}`}>
                    {isSelected && <Check size={10} strokeWidth={3} />}
                  </span>
                )}
                <span className={`room-msg-ava ${isBot ? 'bot' : ''} ${grouped ? 'ghost' : ''}`}>
                  {grouped ? '' : isBot ? '♪' : <UserAvatar seed={msg.senderId || msg.senderName || '?'} portrait={portraits[msg.senderId]} />}
                </span>
                <div className="room-msg-main">
                  {!grouped && (
                    <header className="room-msg-meta">
                      <b>{isBot ? 'Müzik botu' : msg.senderName}</b>
                      {isMe && <em>sen</em>}
                      {isBot && <em>sistem</em>}
                      <time>{messageClock(msg.createdAt)}</time>
                      {!selectionMode && canDeleteThis && (
                        <button
                          type="button"
                          className="room-msg-del"
                          title="Mesajı sil"
                          onClick={(e) => { e.stopPropagation(); handleDeleteSingle(msg.id); }}
                        >
                          <Trash2 size={11} />
                        </button>
                      )}
                    </header>
                  )}
                  <div className="room-msg-bubble">
                    {msg.attachments?.length ? (
                      <div className="room-chat-files">
                        {msg.attachments.map((file) => (
                          <AttachmentCard key={file.path || file.url} file={file} own={isMe} detailed />
                        ))}
                      </div>
                    ) : null}
                    {msg.content ? (
                      <p>{formatChatContent(msg.content)}</p>
                    ) : null}
                  </div>
                </div>
              </article>
            </React.Fragment>
          );
        })}
        {messages.length === 0 && (
          <div className="room-chat-empty">
            <MessageSquare size={26} />
            <b>Sohbet boş</b>
            <span>Ekran görüntüsü, klip veya PDF bırak — burada oynatılır.</span>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {pending.length > 0 && (
        <div className="room-chat-pending">
          <p>{pending.length} dosya hazır · gönderince herkes görür</p>
          {pending.map((item) => {
            const kind = kindFromMime(item.file.type, item.file.name);
            return (
              <div key={item.id} className="room-chat-chip">
              {item.preview && kind === 'image' ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={item.preview} alt="" />
              ) : item.preview && kind === 'video' ? (
                <video src={item.preview} muted playsInline />
              ) : (
                <b>{item.file.name.slice(0, 18)}</b>
              )}
                <span>{attachmentKindLabel(kind)} · {formatBytes(item.file.size)}</span>
                <button type="button" onClick={() => removePending(item.id)} aria-label="Kaldır">
                  <X size={11} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      <div className="room-chat-composer">
        <input
          ref={fileRef}
          type="file"
          multiple
          hidden
          accept="image/*,video/*,audio/*,.pdf,.zip,.txt"
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          className="room-chat-attach-btn"
          title="Dosya ekle · 30 MB"
          disabled={sending}
          onClick={() => fileRef.current?.click()}
        >
          <Paperclip size={15} />
        </button>
        <input
          type="text"
          value={input}
          onChange={e => setInput(e.target.value)}
          onPaste={(e) => {
            const files = Array.from(e.clipboardData.files || []);
            if (files.length) {
              e.preventDefault();
              addFiles(files);
            }
          }}
          onKeyDown={e => e.key === 'Enter' && sendMessage()}
          disabled={sending}
          placeholder={sending ? 'Dosya gönderiliyor…' : 'Yaz, yapıştır veya dosya bırak'}
        />
        <button
          type="button"
          onClick={sendMessage}
          disabled={!canSend}
          className="btn btn-primary btn-sm"
          style={{ padding: '0 10px', borderRadius: 8, height: 30, flexShrink: 0 }}
        >
          {sending ? '…' : <Send size={13} />}
        </button>
      </div>
      {dragOver && !sending && <div className="room-chat-drop">Dosyayı bırak · en fazla 30 MB</div>}
      {copyMenu && (
        <div className="room-msg-copy" style={{ left: copyMenu.x, top: copyMenu.y }} role="menu">
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(copyMenu.text);
                toast.success('Mesaj kopyalandı');
              } catch {
                toast.error('Kopyalanamadı');
              }
              setCopyMenu(null);
            }}
          >
            <Copy size={14} /> Kopyala
          </button>
          <button type="button" onClick={() => setCopyMenu(null)}>Kapat</button>
        </div>
      )}
      {upload && (
        <div className="room-chat-upload" role="status" aria-live="polite">
          <div className="room-chat-upload-card">
            <div className="room-chat-upload-media">
              {upload.preview && upload.kind === 'image' ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={upload.preview} alt="" />
              ) : upload.preview && upload.kind === 'video' ? (
                <video src={upload.preview} muted playsInline />
              ) : (
                <Loader2 size={22} className="room-chat-spin" />
              )}
              <span className="room-chat-upload-spin"><Loader2 size={16} /></span>
            </div>
            <b>{upload.kind === 'video' ? 'Video yükleniyor' : upload.kind === 'image' ? 'Görsel yükleniyor' : 'Dosya yükleniyor'}</b>
            <span>{upload.name}</span>
            <div className="room-chat-upload-bar"><i style={{ width: `${upload.pct}%` }} /></div>
            <em>{upload.pct}% · {upload.index}/{upload.total}</em>
          </div>
        </div>
      )}
    </div>
  );
}

function OkeyPlusGameLayerWrapper({ roomId }: { roomId: string }) {
  const { view, setView } = useOkeyPlusUi();
  const { data: session } = useSession();
  const userId = session?.user?.id || session?.user?.email || '';
  const { tables } = useServerGame('okeyplus', 'okeytables', roomId, userId);
  const { matches } = useLinkupGame(roomId);
  const blackjack = useBlackjackGame(roomId);
  const bj = blackjack.state;
  const batak = useBatakGame(roomId, userId);
  const seated = (seats: { type: string; userId: string }[]) =>
    !!userId && seats.some((s) => s.type === 'human' && s.userId === userId);
  const active = {
    okey: tables.some((t) => seated(t.state.seats) && !matchOver(t.state)),
    linkup: matches.some((m) => seated(m.state.seats) && m.state.phase !== 'finished'),
    blackjack: !!bj && seated(bj.seats.map((x) => ({ type: x ? 'human' : 'open', userId: x?.userId ?? '' }))),
    batak: batak.tables.some((t) => seated(t.state.seats) && t.state.phase !== 'finished'),
  };
  const [canClear, setCanClear] = useState(false);
  const phaseSeen = useRef(new Map<string, { phase: string; at: number }>());
  useEffect(() => {
    let stop = false;
    fetch('/api/games/kule101', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomId, op: 'sweep', permissions: true }),
    })
      .then((res) => res.json())
      .then((data) => {
        if (!stop && typeof data.canClear === 'boolean') setCanClear(data.canClear);
      })
      .catch(() => {});
    return () => { stop = true; };
  }, [roomId]);
  useEffect(() => {
    const now = Date.now();
    let next = Infinity;
    const arm = (key: string, phase: string, wait: number) => {
      const prev = phaseSeen.current.get(key);
      if (!prev || prev.phase !== phase) phaseSeen.current.set(key, { phase, at: now });
      next = Math.min(next, (phaseSeen.current.get(key)?.at ?? now) + wait);
    };
    let okey = false;
    let idle = false;
    for (const table of tables) {
      const phase = table.state.phase;
      if (phase === 'playing' && table.state.turnDeadline) {
        okey = true;
        next = Math.min(next, table.state.turnDeadline + 200);
      } else if (phase === 'finished') {
        okey = true;
        idle = true;
        arm(`ok:${table.id}`, phase, 25_000);
      } else if (phase === 'lobby') {
        okey = true;
        idle = true;
        arm(`ok:${table.id}`, phase, 15 * 60_000);
      }
    }
    let linkup = false;
    for (const match of matches) {
      const state = match.state;
      if (state.phase === 'playing' || state.phase === 'roundEnd') {
        linkup = true;
        const due = state.phase === 'roundEnd' ? state.nextAt : state.deadline;
        const plan = state.plan?.at ?? Infinity;
        next = Math.min(next, due + 200, plan + 200);
      } else if (state.phase === 'finished') {
        linkup = true;
        idle = true;
        arm(`lu:${match.id}`, state.phase, 45_000);
      } else if (state.phase === 'lobby') {
        linkup = true;
        idle = true;
        arm(`lu:${match.id}`, state.phase, 15 * 60_000);
      }
    }
    let casino = false;
    if (bj && bj.seats.some(Boolean)) {
      casino = true;
      if (bj.phase === 'betting') {
        if (bj.deadline) next = Math.min(next, bj.deadline + 200);
        else arm('bj', `betting-${bj.round}`, 11 * 60_000);
      } else {
        const due = bj.phase === 'dealer' ? bj.settleAt : bj.phase === 'payout' ? bj.nextAt : bj.deadline;
        next = Math.min(next, due + 400);
      }
    }
    let batakOn = false;
    for (const bt of batak.tables) {
      const st = bt.state;
      if (st.phase === 'finished') {
        batakOn = true; idle = true; arm(`bt:${bt.id}`, st.phase, 60_000);
      } else if (st.phase === 'lobby') {
        batakOn = true; idle = true; arm(`bt:${bt.id}`, st.phase, 15 * 60_000);
      } else {
        batakOn = true;
        const due = st.phase === 'trickEnd' || st.phase === 'handEnd' ? st.nextAt : (st.botAt || st.deadline);
        if (due) next = Math.min(next, due + 300);
      }
    }
    if (!okey && !linkup && !casino && !batakOn) return;
    let stop = false;
    const id = window.setTimeout(() => {
      if (stop) return;
      const games = okey ? (idle ? ['okeyplus', 'kule101'] : ['okeyplus']) : [];
      fetch('/api/games/kule101', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId, op: 'sweep', games, linkup, blackjack: casino, batak: batakOn }),
      })
        .then((res) => res.json())
        .then((data) => {
          if (!stop && typeof data.canClear === 'boolean') setCanClear(data.canClear);
        })
        .catch(() => {});
    }, Math.max(400, next - Date.now()));
    return () => { stop = true; window.clearTimeout(id); };
  }, [roomId, tables, matches, bj, batak.tables]);
  const clearGames = async () => {
    const res = await fetch('/api/games/kule101', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomId, op: 'clear' }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Oyunlar kapatılamadı.');
  };
  return (
    <>
      <GamesStore open={view === 'store'} onPlay={(id) => setView(id)} onClose={() => setView('closed')} active={active} />
      <OkeyPlusGameLayer roomId={roomId} open={view === 'okey'} onClose={() => setView('store')} canClear={canClear} onClear={clearGames} />
      <LinkupGameLayer roomId={roomId} open={view === 'linkup'} onClose={() => setView('store')} canClear={canClear} onClear={clearGames} />
      <BlackjackGameLayer game={blackjack} open={view === 'blackjack'} onClose={() => setView('store')} />
      <BatakGameLayer game={batak} open={view === 'batak'} onClose={() => setView('store')} />
    </>
  );
}
