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
import { motion, AnimatePresence } from 'framer-motion';
import {
  collection, onSnapshot, query, where, doc, addDoc, serverTimestamp, orderBy, limit,
  getDoc, updateDoc, deleteDoc, getDocs, increment, setDoc, writeBatch
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { RoomMessage, TowerMember } from '@/types';
import { toast } from 'sonner';
import {
  Mic, MicOff, PhoneOff,
  MessageSquare, Shield, Settings,
  Headphones,
  HeadphoneOff,
  AlertCircle,
  Volume2,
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
  CheckSquare,
  Check,
  X,
  Send,
  Monitor,
} from 'lucide-react';
import { useVoiceGlobal } from '@/providers/VoiceProvider';
import { useLoading } from '@/providers/LoadingProvider';
import { updateUserSettings } from '@/lib/user';
import { KuleliWaveSilhouette } from '@/components/landing/KuleliWaveSilhouette';
import Link from 'next/link';
import { ConfirmLeaveModal } from '@/components/room/ConfirmLeaveModal';
import { RoomMusicPanel } from '@/components/room/RoomMusicPanel';
import { MusicCommandHint } from '@/components/room/MusicCommandHint';
import { useMusic } from '@/providers/MusicProvider';
import { parseMusicCommand } from '@/lib/music/parse-command';
import { MUSIC_BOT_ID } from '@/lib/music/types';
import { ParticipantContextMenu } from '@/components/room/ParticipantContextMenu';
import { getInitials, formatTimestamp } from '@/lib/utils';
import { useTower } from '@/providers/TowerProvider';
import Tooltip from '@/components/ui/Tooltip';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { playJoinSound, playLeaveSound } from '@/lib/audio';
import { isSuper, hasPermission, canManage, getRoleLabel, getRoleColor } from '@/lib/roles';
import type { TowerRole } from '@/types';

import { RoomBannedState } from '@/components/room/RoomBannedState';
import { MicPermissionBanner } from '@/components/room/MicPermissionBanner';
import { useRoomChat } from '@/providers/RoomChatProvider';

export default function RoomPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const { data: session, status } = useSession();
  const router = useRouter();

  const roomId = params.roomId as string;
  const isGuest = session?.user?.id?.startsWith('guest_') || (session?.user as any)?.isGuest || searchParams.get('guest') === 'true';
  const guestName = searchParams.get('name') || session?.user?.name || 'Misafir';

  const [token, setToken] = useState<string | null>(null);
  const [tokenRoomId, setTokenRoomId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [roomData, setRoomData] = useState<any>(null);
  const [towerData, setTowerData] = useState<any>(null);
  const [isBanned, setIsBanned] = useState(false);
  const [isKicked, setIsKicked] = useState(false);
  const { setActiveTowerId } = useTower();
  const { showLoading, hideLoading } = useLoading();

  const [userMember, setUserMember] = useState<any>(null);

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
    if (!roomId || !participantId) return;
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
                  setUserMember(mData);
                  setIsBanned(mData.role === 'harbis' && !isSuper(userEmail));
                } else {
                  setUserMember({ role: 'cadet' });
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
      } catch (e: any) {
        setError(e?.message || 'Odaya bağlanılamadı. Lütfen tekrar deneyin.');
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
}: any) {
  const {
    participants, isMuted, setIsMuted, isDeafened, setIsDeafened,
    audioInputs, audioOutputs, refreshDevices, leaveRoom,
    micPermission, requestMicPermission,
    participantVolumes, setParticipantVolume,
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

  // Kule üyeleri listesi (roller ve ceza durumları için)
  const [towerMembers, setTowerMembers] = useState<TowerMember[]>([]);

  useEffect(() => {
    if (!towerData?.id) return;
    const q = query(collection(db, 'towerMembers'), where('towerId', '==', towerData.id));
    const unsub = onSnapshot(q, (snap) => {
      const members = snap.docs.map(d => ({ id: d.id, ...d.data() } as TowerMember));
      setTowerMembers(members);
    });
    return () => unsub();
  }, [towerData?.id]);

  // Sağ tık context menu state
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; participant: any } | null>(null);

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
    if (!towerData?.id) return;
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
  }, [roomId, towerData?.id, towerData?.name, roomData?.name, session?.user]);

  // Rol / Ceza Güncelleme (Sefil / Harbiş / Ceza Kaldır)
  const handlePunish = useCallback(async (targetUserId: string, newRole: TowerRole, durationHours: number | null = null) => {
    if (!towerData?.id) return;
    try {
      const memberId = `${towerData.id}_${targetUserId}`;
      const memberRef = doc(db, 'towerMembers', memberId);
      const memberSnap = await getDoc(memberRef);

      if (!memberSnap.exists()) {
        toast.error('Kullanıcı kule üyesi olarak bulunamadı.');
        return;
      }

      const mData = memberSnap.data() as TowerMember;
      const updates: any = { role: newRole };

      if (newRole === 'sefil' || newRole === 'harbis') {
        updates.originalRole = mData.role === 'sefil' || mData.role === 'harbis' ? mData.originalRole : mData.role;
        if (durationHours) {
          const end = new Date();
          end.setHours(end.getHours() + durationHours);
          updates.punishmentEnd = end;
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
  }, [towerData?.id, roomId, kickParticipant]);

  // Kuleden Tamamen Atma (Ban / Kick from Tower)
  const handleRemoveFromTower = useCallback(async (targetUserId: string) => {
    if (!towerData?.id) return;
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
  }, [towerData?.id, kickParticipant]);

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
        </div>
        {showChat && (
          <div style={{ width: 320, borderLeft: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', background: 'var(--bg-surface)', flexShrink: 0 }}>
            <RoomChat
              roomId={roomId}
              participantName={participantName}
              userRole={userMember?.role}
              userEmail={session?.user?.email}
              userId={session?.user?.id || session?.user?.email}
            />
          </div>
        )}
      </div>

      <div style={{ padding: '12px 20px', borderTop: '1px solid var(--border-subtle)', background: 'var(--bg-surface)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, flexShrink: 0 }}>
        <Tooltip content={isMuted ? 'Mikrofonu aç' : 'Mikrofonu kapat'} position="top">
          <button onClick={toggleMute} className={`btn btn-icon ${isMuted ? 'btn-danger' : 'btn-ghost'}`} style={{ width: 44, height: 44 }}>
            {isMuted ? <MicOff size={18} color="var(--color-danger)" /> : <Mic size={18} />}
          </button>
        </Tooltip>
        <Tooltip content={isDeafened ? 'Sesi aç' : 'Sesi kapat'} position="top">
          <button onClick={() => setIsDeafened(!isDeafened)} className={`btn btn-icon ${isDeafened ? 'btn-danger' : 'btn-ghost'}`} style={{ width: 44, height: 44 }}>
            {isDeafened ? <HeadphoneOff size={18} color="var(--color-danger)" /> : <Headphones size={18} />}
          </button>
        </Tooltip>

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

        <button onClick={() => setShowConfirmLeave(true)} className="btn btn-danger" style={{ padding: '10px 20px' }}><PhoneOff size={16} /> Odadan Ayrıl</button>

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

function ParticipantTile({ participant, currentVolume, steamPresence, onContextMenu }: {
  participant: any;
  currentVolume: number;
  steamPresence?: any;
  onContextMenu: (e: React.MouseEvent, p: any) => void;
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
        <div style={{ width: 52, height: 52, borderRadius: '50%', background: isLocal ? 'var(--accent-warm)' : 'var(--accent-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.1rem', fontWeight: 800, color: '#0c0a09' }}>
          {getInitials(participant.name || participant.identity || '?')}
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



function formatChatContent(content: string) {
  const parts = content.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={i} className="music-chat-code">{part.slice(1, -1)}</code>;
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

function RoomChat({
  roomId,
  participantName,
  userRole,
  userEmail,
  userId
}: {
  roomId: string;
  participantName: string;
  userRole?: string;
  userEmail?: string | null;
  userId?: string | null;
}) {
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const { sendCommand } = useMusic();

  // Silme & Çoklu Seçim Durumu
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedMsgIds, setSelectedMsgIds] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);

  const canDeleteAny = hasPermission((userRole as any) || 'cadet', 'delete_messages', userEmail);

  useEffect(() => {
    const q = query(collection(db, 'rooms', roomId, 'messages'), orderBy('createdAt', 'asc'), limit(100));
    return onSnapshot(q, (snap) => {
      setMessages(snap.docs.map(d => ({ id: d.id, ...d.data() } as RoomMessage)));
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    });
  }, [roomId]);

  const sendMessage = async () => {
    if (!input.trim() || sending) return;
    const text = input.trim();
    setSending(true);
    try {
      await addDoc(collection(db, 'rooms', roomId, 'messages'), {
        roomId,
        senderId: userId || '',
        senderEmail: userEmail || '',
        senderName: participantName,
        content: text,
        createdAt: serverTimestamp(),
        type: 'text'
      });
      setInput('');
      if (parseMusicCommand(text)) {
        const result = await sendCommand(text);
        if (!result.ok && result.error) toast.error(result.error);
      }
    } finally { setSending(false); }
  };

  // Tekli Mesaj Silme
  const handleDeleteSingle = async (msgId: string) => {
    try {
      await deleteDoc(doc(db, 'rooms', roomId, 'messages', msgId));
      toast.success('Mesaj silindi.');
    } catch (err) {
      console.error('Mesaj silinemedi:', err);
      toast.error('Mesaj silinirken hata oluştu.');
    }
  };

  // Çoklu Mesaj Silme (Batch)
  const handleDeleteSelected = async () => {
    if (selectedMsgIds.length === 0 || deleting) return;
    setDeleting(true);
    try {
      const batch = writeBatch(db);
      selectedMsgIds.forEach((id) => {
        batch.delete(doc(db, 'rooms', roomId, 'messages', id));
      });
      await batch.commit();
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

  return (
    <>
      <div style={{
        padding: '12px 14px',
        borderBottom: '1px solid var(--border-subtle)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexShrink: 0
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <MessageSquare size={15} color="var(--accent-primary)" />
          <span style={{ fontSize: 13, fontWeight: 600 }}>Sohbet</span>
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>({messages.length})</span>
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

      <div style={{ flex: 1, overflowY: 'auto', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        {messages.map(msg => {
          const isBot = msg.senderId === MUSIC_BOT_ID || msg.type === 'system';
          const isMe = !isBot && (msg.senderId === userId || msg.senderName === participantName);
          const isSelected = selectedMsgIds.includes(msg.id);
          const canDeleteThis = canDeleteAny || isMe;

          return (
            <div
              key={msg.id}
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 8,
                padding: selectionMode ? '4px 6px' : '0',
                borderRadius: 8,
                background: isSelected ? 'rgba(239, 68, 68, 0.08)' : 'transparent',
                cursor: selectionMode ? 'pointer' : 'default',
                transition: 'background 0.15s ease'
              }}
              onClick={() => {
                if (selectionMode) toggleSelect(msg.id);
              }}
            >
              {/* Checkbox */}
              {selectionMode && (
                <div style={{ alignSelf: 'center', flexShrink: 0 }}>
                  <div style={{
                    width: 15,
                    height: 15,
                    borderRadius: 4,
                    border: isSelected ? '2px solid #EF4444' : '2px solid var(--border-subtle)',
                    background: isSelected ? '#EF4444' : 'transparent',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#fff',
                    fontSize: 8
                  }}>
                    {isSelected && <Check size={10} strokeWidth={3} />}
                  </div>
                </div>
              )}

              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 2 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: isBot ? 'var(--accent-primary)' : isMe ? 'var(--accent-primary)' : 'var(--text-secondary)' }}>
                    {msg.senderName}
                  </span>
                  {!selectionMode && canDeleteThis && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteSingle(msg.id);
                      }}
                      title="Mesajı Sil"
                      className="btn btn-icon btn-ghost"
                      style={{
                        width: 20,
                        height: 20,
                        borderRadius: 4,
                        color: '#EF4444',
                        background: 'rgba(239, 68, 68, 0.08)',
                        opacity: 0.6,
                        transition: 'opacity 0.15s',
                        padding: 0
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.opacity = '1')}
                      onMouseLeave={(e) => (e.currentTarget.style.opacity = '0.6')}
                    >
                      <Trash2 size={11} />
                    </button>
                  )}
                </div>
                <p style={{ fontSize: 13, color: 'var(--text-primary)', margin: 0, wordBreak: 'break-word', lineHeight: 1.4, whiteSpace: 'pre-wrap' }}>
                  {formatChatContent(msg.content)}
                </p>
              </div>
            </div>
          );
        })}
        {messages.length === 0 && (
          <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', opacity: 0.3, gap: 8 }}>
            <MessageSquare size={24} />
            <span style={{ fontSize: 12 }}>Henüz mesaj yok</span>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <div style={{ padding: '10px 14px', borderTop: '1px solid var(--border-subtle)', display: 'flex', gap: 8 }}>
        <input
          type="text"
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && sendMessage()}
          placeholder="Mesaj yaz...  ·  !play şarkı"
          style={{
            flex: 1,
            background: 'var(--bg-elevated)',
            border: 'none',
            borderRadius: 8,
            padding: '8px 12px',
            fontSize: 13,
            color: 'var(--text-primary)',
            outline: 'none'
          }}
        />
        <button
          onClick={sendMessage}
          disabled={!input.trim() || sending}
          className="btn btn-primary btn-sm"
          style={{ padding: '0 12px', borderRadius: 8 }}
        >
          <Send size={13} />
        </button>
      </div>
    </>
  );
}
