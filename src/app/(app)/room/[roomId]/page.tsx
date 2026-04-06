'use client';

import { useState, useEffect, useRef } from 'react';
import { useSession } from 'next-auth/react';
import { useParams, useSearchParams, useRouter } from 'next/navigation';
import {
  LiveKitRoom,
  useParticipants,
  useLocalParticipant,
  useTracks,
  AudioTrack,
  useRoomInfo,
  RoomAudioRenderer,
  ControlBar,
} from '@livekit/components-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Track } from 'livekit-client';
import {
  collection, onSnapshot, query, orderBy, addDoc, serverTimestamp, limit, where, getDoc, doc
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { RoomMessage } from '@/types';
import { toast } from 'sonner';
import {
  Mic, MicOff, PhoneOff,
  MessageSquare, ChevronRight, ChevronLeft,
  Users, Send, Shield, Settings, Castle,
  Headphones,
  HeadphoneOff,
  ChevronUp
} from 'lucide-react';
import { useVoiceGlobal } from '@/providers/VoiceProvider';
import { updateUserSettings } from '@/lib/user';
import { KuleliWaveSilhouette } from '@/components/landing/KuleliWaveSilhouette';
import Link from 'next/link';
import { ConfirmLeaveModal } from '@/components/room/ConfirmLeaveModal';
import Image from 'next/image';
import { getInitials, formatTimestamp } from '@/lib/utils';
import { useTower } from '@/providers/TowerProvider';
import Tooltip from '@/components/ui/Tooltip';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { playJoinSound, playLeaveSound } from '@/lib/audio';
import { isSuper } from '@/lib/roles';

export default function RoomPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const { data: session } = useSession();
  const router = useRouter();

  const roomId = params.roomId as string;
  const isGuest = searchParams.get('guest') === 'true';
  const guestName = searchParams.get('name') || 'Misafir';

  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [roomData, setRoomData] = useState<any>(null);
  const [towerData, setTowerData] = useState<any>(null);
  const { setActiveTowerId } = useTower();

  const [userMember, setUserMember] = useState<any>(null);

  // Kullanıcı bilgileri
  const participantName = isGuest ? guestName : (session?.user?.nickname || session?.user?.name || 'Kullanıcı');
  const participantId = isGuest
    ? (typeof window !== 'undefined' ? JSON.parse(sessionStorage.getItem('guestUser') || '{}').id || `guest_${Date.now()}` : `guest_${Date.now()}`)
    : (session?.user?.id || session?.user?.email || `user_${Date.now()}`);

  const userEmail = session?.user?.email;

  const { activeRoomId, joinRoom } = useVoiceGlobal();

  const [isLeaving, setIsLeaving] = useState(false);
  const hasAttemptedJoin = useRef(false);

  useEffect(() => {
    // Only join automatically if we haven't joined yet and have a token
    if (token && !activeRoomId && !isLeaving && !hasAttemptedJoin.current) {
      joinRoom(roomId, token);
      hasAttemptedJoin.current = true;
    }
  }, [token, activeRoomId, roomId, joinRoom, isLeaving]);

  useEffect(() => {
    if (!isGuest && !session) {
      const currentUrl = encodeURIComponent(`/room/${roomId}`);
      router.push(`/login?callbackUrl=${currentUrl}`);
      return;
    }

    const fetchRoomAndToken = async () => {
      try {
        // Fetch Room Data
        const q = query(collection(db, 'rooms'), where('id', '==', roomId));
        const unsubRoom = onSnapshot(q, (querySnap) => {
          if (!querySnap.empty) {
            const rData = querySnap.docs[0].data();
            setRoomData(rData);

            // If towerId exists, fetch tower and member info
            if (rData.towerId) {
              setActiveTowerId(rData.towerId);

              const towerQuery = query(collection(db, 'towers'), where('id', '==', rData.towerId));
              onSnapshot(towerQuery, (tSnap) => {
                if (!tSnap.empty) setTowerData(tSnap.docs[0].data());
              });

              // Fetch Member Role
              if (!isGuest) {
                const memberId = `${rData.towerId}_${participantId}`;
                onSnapshot(doc(db, 'towerMembers', memberId), (mSnap) => {
                  if (mSnap.exists()) {
                    const mData = mSnap.data();
                    setUserMember(mData);

                    // HARBİŞ KONTROLÜ
                    if (mData.role === 'harbis' && !isSuper(userEmail)) {
                      setError('Bu haksızlık! Harbiş rolünde olduğun için odaya girişin yasaklandı.');
                    }
                  } else {
                    // Üye değilse ama odaya girdiyse (belki public oda)
                    setUserMember({ role: 'cadet' });
                  }
                });
              }
            }
          }
        });

        // Token fetch
        const res = await fetch('/api/livekit/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            roomName: roomId,
            participantName,
            participantId,
          }),
        });

        if (!res.ok) throw new Error('Token alınamadı');
        const data = await res.json();
        setToken(data.token);
      } catch (e) {
        setError('Odaya bağlanılamadı. Lütfen tekrar deneyin.');
      } finally {
        setLoading(false);
      }
    };

    fetchRoomAndToken();
  }, [roomId, session, isGuest, participantId, userEmail]);

  if (loading) {
    return (
      <div
        style={{
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 16,
        }}
      >
        <div
          style={{
            width: 64,
            height: 64,
            borderRadius: '50%',
            background: 'var(--accent-primary-muted)',
            border: '2px solid var(--accent-primary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            animation: 'amberPulse 1.5s ease-in-out infinite',
          }}
        >
          <Mic size={28} color="var(--accent-primary)" />
        </div>
        <p style={{ color: 'var(--text-secondary)' }}>Odaya bağlanılıyor...</p>
      </div>
    );
  }

  if (error || !token) {
    return (
      <div
        style={{
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 16,
          padding: 24,
          textAlign: 'center',
        }}
      >
        {error.includes('Harbiş') ? (
          <div style={{ padding: 32, background: 'rgba(239,68,68,0.1)', borderRadius: 24, border: '1px solid rgba(239,68,68,0.2)', maxWidth: 400 }}>
            <Shield size={48} color="#EF4444" style={{ marginBottom: 16 }} />
            <h3 style={{ color: '#EF4444', marginBottom: 8, fontWeight: 800 }}>ERİŞİM ENGELLENDİ</h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: 14, lineHeight: 1.6 }}>{error}</p>
            <Link href="/lobby" className="btn btn-danger" style={{ marginTop: 24, width: '100%' }}>Geri Dön</Link>
          </div>
        ) : (
          <>
            <p style={{ color: 'var(--color-danger)', fontSize: 16 }}>{error || 'Bağlantı hatası'}</p>
            <button onClick={() => window.location.reload()} className="btn btn-primary">
              Tekrar Dene
            </button>
            <Link href="/lobby" className="btn btn-ghost">Lobiye Dön</Link>
          </>
        )}
      </div>
    );
  }



  if (isLeaving) {
    return (
      <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p style={{ color: 'var(--text-secondary)' }}>Odadan ayrılıyorsunuz...</p>
      </div>
    );
  }

  if (activeRoomId !== roomId) {
    return (
      <div
        style={{
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 20,
        }}
      >
        <p style={{ color: 'var(--text-secondary)' }}>
          {hasAttemptedJoin.current ? 'Ses kanalından ayrıldınız.' : 'Ses sunucusuna bağlanılıyor...'}
        </p>
        {hasAttemptedJoin.current && (
          <button
            onClick={() => {
              hasAttemptedJoin.current = false;
              // Trigger re-render to fire useEffect
              setIsLeaving(false);
            }}
            className="btn btn-primary"
          >
            Ses Kanalına Geri Katıl
          </button>
        )}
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
      setIsLeaving={setIsLeaving}
      setToken={setToken}
    />
  );
}

// ===== ROOM INNER (LiveKit context içinde) =====
function RoomInner({
  roomId,
  participantName,
  participantId,
  isGuest,
  roomData,
  towerData,
  userMember,
  setIsLeaving,
  setToken,
}: {
  roomId: string;
  participantName: string;
  participantId: string;
  isGuest: boolean;
  roomData: any;
  towerData: any;
  userMember: any;
  setIsLeaving: (v: boolean) => void;
  setToken: (v: string | null) => void;
}) {
  // Remove useLocalParticipant
  const { 
    participants, isMuted, setIsMuted, isDeafened, setIsDeafened, 
    audioInputs, audioOutputs, refreshDevices 
  } = useVoiceGlobal();
  const { data: session, update } = useSession();
  const [showDeviceSettings, setShowDeviceSettings] = useState(false);

  const userSettings = (session?.user as any)?.settings;
  const [noiseSuppression, setNoiseSuppression] = useState(userSettings?.noiseSuppression ?? true);
  const [showChat, setShowChat] = useState(true);
  const router = useRouter();
  const deviceSettingsRef = useRef<HTMLDivElement>(null);
  const prevParticipantsRef = useRef<string[]>([]);

  // Join/Leave Ses Bildirimleri
  useEffect(() => {
    const currentIds = participants.map(p => p.identity);
    const prevIds = prevParticipantsRef.current;

    if (prevIds.length > 0) {
      // Yeni gelenleri bul (Kendi ID'miz hariç)
      const joined = currentIds.filter(id => !prevIds.includes(id) && id !== participantId);
      if (joined.length > 0) playJoinSound();

      // Ayrılanları bul
      const left = prevIds.filter(id => !currentIds.includes(id) && id !== participantId);
      if (left.length > 0) playLeaveSound();
    }

    prevParticipantsRef.current = currentIds;
  }, [participants, participantId]);

  // Click outside listener for device settings
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (deviceSettingsRef.current && !deviceSettingsRef.current.contains(event.target as Node)) {
        setShowDeviceSettings(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Copy room link
  const [linkCopied, setLinkCopied] = useState(false);
  const copyRoomLink = () => {
    navigator.clipboard.writeText(window.location.href);
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 2000);
  };

  const toggleMute = () => {
    if (userMember?.role === 'sefil' && !isSuper(session?.user?.email)) return;
    setIsMuted(!isMuted);
  };

  // SEFİL MUTE KONTROLÜ
  useEffect(() => {
    if (userMember?.role === 'sefil' && !isSuper(session?.user?.email)) {
      setIsMuted(true);
    }
  }, [userMember, session]);

  const toggleDeafen = () => {
    setIsDeafened(!isDeafened);
    // Volume control handled by RoomAudioRenderer
  };

  const leaveRoomImpl = () => {
    if (roomData?.towerId) {
      router.push(`/tower/${roomData.towerId}`);
    } else {
      router.push('/lobby');
    }
  };

  const [showConfirmLeave, setShowConfirmLeave] = useState(false);
  const { leaveRoom } = useVoiceGlobal();

  const handleLeaveClick = () => {
    setShowConfirmLeave(true);
  };

  const confirmLeave = () => {
    setIsLeaving(true);
    setToken(null);
    leaveRoom();
    leaveRoomImpl();
    setShowConfirmLeave(false);
  };


  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      {/* Room Header */}
      <div
        style={{
          padding: '14px 20px',
          borderBottom: '1px solid var(--border-subtle)',
          background: 'var(--bg-surface)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div
            style={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              background: 'var(--color-success)',
              animation: 'amberPulse 2s infinite',
              boxShadow: '0 0 6px var(--color-success)',
            }}
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {towerData && (
              <>
                <Link href={`/tower/${towerData.id}`} style={{
                  color: 'var(--text-muted)',
                  textDecoration: 'none',
                  fontSize: '0.9rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4
                }}>
                  <Castle size={14} /> {towerData.name}
                </Link>
                <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>/</span>
              </>
            )}
            <h2 style={{ fontFamily: 'Outfit, sans-serif', fontSize: '1rem', fontWeight: 700 }}>
              {roomData?.name || roomId}
            </h2>
          </div>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {participants.length} katılımcı
          </span>
          {isGuest && (
            <span className="badge" style={{ fontSize: 11 }}>Misafir</span>
          )}
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button
            onClick={copyRoomLink}
            className="btn btn-ghost btn-sm"
            id="room-copy-link-btn"
          >
            {linkCopied ? '✓ Kopyalandı' : '🔗 Linki Paylaş'}
          </button>
          <Tooltip content="Sohbeti göster/gizle" position="top">
            <button
              onClick={() => setShowChat(!showChat)}
              className="btn btn-icon btn-ghost"
              id="room-toggle-chat-btn"
            >
              <MessageSquare size={16} />
            </button>
          </Tooltip>
        </div>
      </div>

      {/* Ana içerik: katılımcılar + chat */}
      <div style={{ flex: 1, overflow: 'hidden', display: 'flex' }}>
        <div
          style={{
            flex: 1,
            padding: 20,
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            position: 'relative', // Ensure silhouette stays here
          }}
        >
          <KuleliWaveSilhouette />
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
              gap: 12,
              alignContent: 'start',
            }}
          >
            {participants.map((participant) => (
              <ParticipantTile key={participant.identity} participant={participant} />
            ))}
          </div>
        </div>

        {/* Chat paneli */}
        {showChat && (
          <div
            style={{
              width: 300,
              borderLeft: '1px solid var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              background: 'var(--bg-surface)',
              flexShrink: 0,
            }}
          >
            <RoomChat roomId={roomId} participantName={participantName} />
          </div>
        )}
      </div>

      {/* Kontrol çubuğu */}
      <div
        style={{
          padding: '12px 20px',
          borderTop: '1px solid var(--border-subtle)',
          background: 'var(--bg-surface)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 10,
          flexShrink: 0,
        }}
      >
        {/* Mikrofon */}
        <Tooltip content={userMember?.role === 'sefil' ? 'Sefil rolündesiniz, konuşamazsınız' : (isMuted ? 'Mikrofonu aç' : 'Mikrofonu kapat')} position="top">
          <button
            onClick={toggleMute}
            className={`btn btn-icon ${isMuted ? 'btn-danger' : 'btn-ghost'}`}
            style={{
              width: 44,
              height: 44,
              opacity: (userMember?.role === 'sefil' && !isSuper(session?.user?.email)) ? 0.5 : 1,
              cursor: (userMember?.role === 'sefil' && !isSuper(session?.user?.email)) ? 'not-allowed' : 'pointer'
            }}
            id="room-mute-btn"
            disabled={userMember?.role === 'sefil' && !isSuper(session?.user?.email)}
          >
            {isMuted ? <MicOff size={18} color="var(--color-danger)" /> : <Mic size={18} />}
          </button>
        </Tooltip>

        {/* Ses */}
        <Tooltip content={isDeafened ? 'Sesi aç' : 'Sesi kapat'} position="top">
          <button
            onClick={toggleDeafen}
            className={`btn btn-icon ${isDeafened ? 'btn-danger' : 'btn-ghost'}`}
            style={{ width: 44, height: 44 }}
            id="room-deafen-btn"
          >
            {isDeafened ? <HeadphoneOff size={18} color="var(--color-danger)" /> : <Headphones size={18} />}
          </button>
        </Tooltip>

        {/* Gürültü bastırma */}
        <Tooltip content={noiseSuppression ? 'Gürültü bastırma açık' : 'Gürültü bastırma kapalı'} position="top">
          <button
            onClick={async () => {
              const newVal = !noiseSuppression;
              setNoiseSuppression(newVal);
              const newS = { ...userSettings, noiseSuppression: newVal };
              await updateUserSettings(session!.user.id, newS);
              await update({ settings: newS });
              toast.success(`Gürültü bastırma ${newVal ? 'açıldı' : 'kapatıldı'}.`);
            }}
            className="btn btn-icon btn-ghost"
            style={{
              width: 44,
              height: 44,
              background: noiseSuppression ? 'var(--accent-primary-muted)' : 'transparent',
              border: noiseSuppression ? '1px solid rgba(245,158,11,0.3)' : '1px solid var(--border-default)',
            }}
            id="room-noise-btn"
          >
            <Shield size={18} color={noiseSuppression ? 'var(--accent-primary)' : 'var(--text-muted)'} />
          </button>
        </Tooltip>

        {/* Odayı terk et */}
        <button
          onClick={handleLeaveClick}
          className="btn btn-danger"
          style={{ padding: '10px 20px' }}
          id="room-leave-btn"
        >
          <PhoneOff size={16} />
          Odadan Ayrıl
        </button>

        {/* Cihaz Ayarları Butonu */}
        <div ref={deviceSettingsRef} style={{ position: 'relative' }}>
          <Tooltip content="Cihaz Ayarları" position="top">
            <button
              onClick={() => {
                setShowDeviceSettings(!showDeviceSettings);
                if (!showDeviceSettings) refreshDevices();
              }}
              className="btn btn-icon btn-ghost"
              style={{
                width: 44,
                height: 44,
                background: showDeviceSettings ? 'var(--bg-elevated)' : 'transparent',
                border: showDeviceSettings ? '1px solid var(--accent-primary)' : '1px solid var(--border-default)',
              }}
            >
              <Settings size={18} />
            </button>
          </Tooltip>

          {/* Cihaz Seçim Menüsü (Popover) */}
          <AnimatePresence>
            {showDeviceSettings && (
              <motion.div
                initial={{ opacity: 0, y: 10, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: 0.95 }}
                style={{
                  position: 'absolute',
                  bottom: 'calc(100% + 12px)',
                  right: 0,
                  width: 360,
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 24,
                  padding: 24,
                  boxShadow: '0 20px 40px rgba(0,0,0,0.6)',
                  zIndex: 200,
                  backdropFilter: 'blur(20px) saturate(180%)',
                }}
              >
                <div style={{ display: 'grid', gap: 20 }}>
                  <CustomSelect 
                    label="Giriş Cihazı"
                    icon={<Mic size={14} />}
                    value={userSettings?.preferredInputId || ''}
                    onChange={async (val: string) => {
                      const newS = { ...userSettings, preferredInputId: val };
                      await updateUserSettings(session!.user.id, newS);
                      await update({ settings: newS });
                      toast.success('Giriş cihazı değiştirildi.');
                    }}
                    options={[
                        { value: '', label: 'Varsayılan', icon: <Mic size={14} /> },
                        ...audioInputs.map(d => ({
                            value: d.deviceId,
                            label: d.label || 'Mikrofon',
                            icon: <Mic size={14} />
                        }))
                    ]}
                  />

                  <CustomSelect 
                    label="Çıkış Cihazı"
                    icon={<Headphones size={14} />}
                    value={userSettings?.preferredOutputId || ''}
                    onChange={async (val: string) => {
                      const newS = { ...userSettings, preferredOutputId: val };
                      await updateUserSettings(session!.user.id, newS);
                      await update({ settings: newS });
                      toast.success('Çıkış cihazı değiştirildi.');
                    }}
                    options={[
                        { value: '', label: 'Varsayılan', icon: <Headphones size={14} /> },
                        ...audioOutputs.map(d => ({
                            value: d.deviceId,
                            label: d.label || 'Hoparlör',
                            icon: <Headphones size={14} />
                        }))
                    ]}
                  />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {showConfirmLeave && (
        <ConfirmLeaveModal
          onConfirm={confirmLeave}
          onCancel={() => setShowConfirmLeave(false)}
        />
      )}
    </div>
  );
}

// ===== PARTICIPANT TILE =====
function ParticipantTile({ participant }: { participant: any }) {
  const isSpeaking = participant.isSpeaking;
  const isMuted = !participant.isMicrophoneEnabled;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        padding: '16px 12px',
        borderRadius: 14,
        background: 'var(--bg-elevated)',
        border: isSpeaking
          ? '2px solid var(--accent-primary)'
          : '2px solid var(--border-subtle)',
        transition: 'all 0.2s ease',
        boxShadow: isSpeaking ? '0 0 16px var(--accent-primary-glow)' : 'none',
      }}
    >
      {/* Avatar */}
      <div
        style={{
          position: 'relative',
          marginBottom: 10,
          animation: isSpeaking ? 'speakingRing 1s ease-in-out infinite' : 'none',
        }}
      >
        <div
          style={{
            width: 52,
            height: 52,
            borderRadius: '50%',
            background: 'linear-gradient(135deg, #f59e0b, #d97706)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '1.1rem',
            fontWeight: 800,
            color: '#0c0a09',
            fontFamily: 'Outfit, sans-serif',
          }}
        >
          {getInitials(participant.name || participant.identity || '?')}
        </div>

        {/* Mute indicator */}
        {isMuted && (
          <div
            style={{
              position: 'absolute',
              bottom: -2,
              right: -2,
              width: 18,
              height: 18,
              borderRadius: '50%',
              background: 'var(--color-danger)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: '2px solid var(--bg-elevated)',
            }}
          >
            <MicOff size={10} color="#fff" />
          </div>
        )}
      </div>

      <span
        style={{
          fontSize: 12,
          fontWeight: 600,
          color: isSpeaking ? 'var(--accent-primary)' : 'var(--text-primary)',
          textAlign: 'center',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          maxWidth: '100%',
        }}
      >
        {participant.name || participant.identity}
      </span>

      {isSpeaking && (
        <div style={{ display: 'flex', gap: 2, marginTop: 4 }}>
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="wave-bar"
              style={{
                height: '8px',
                '--duration': `${0.6 + i * 0.2}s`,
                '--delay': `${i * 0.1}s`,
              } as React.CSSProperties}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ===== ROOM CHAT =====
function RoomChat({
  roomId,
  participantName,
}: {
  roomId: string;
  participantName: string;
}) {
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const q = query(
      collection(db, 'rooms', roomId, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(100)
    );

    const unsub = onSnapshot(q, (snap) => {
      const msgs = snap.docs.map((d) => ({ id: d.id, ...d.data() })) as RoomMessage[];
      setMessages(msgs);
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    });

    return () => unsub();
  }, [roomId]);

  const sendMessage = async () => {
    const content = input.trim();
    if (!content || sending) return;

    setSending(true);
    setInput('');

    try {
      await addDoc(collection(db, 'rooms', roomId, 'messages'), {
        roomId,
        senderId: participantName,
        senderName: participantName,
        content,
        createdAt: serverTimestamp(),
        type: 'text',
      });
    } catch (e) {
      console.error('Mesaj gönderilemedi:', e);
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <div
        style={{
          padding: '12px 14px',
          borderBottom: '1px solid var(--border-subtle)',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <MessageSquare size={15} color="var(--accent-primary)" />
        <span style={{ fontSize: 13, fontWeight: 600 }}>Oda Sohbeti</span>
      </div>

      {/* Mesaj listesi */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '12px 14px' }}>
        {messages.length === 0 && (
          <p style={{ fontSize: 13, color: 'var(--text-muted)', textAlign: 'center', marginTop: 24 }}>
            Henüz mesaj yok. İlk mesajı gönder!
          </p>
        )}
        {messages.map((msg) => (
          <div key={msg.id} style={{ marginBottom: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent-primary)' }}>
                {msg.senderName}
              </span>
              <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                {msg.createdAt?.toDate ? formatTimestamp(msg.createdAt.toDate()) : ''}
              </span>
            </div>
            <p
              style={{
                fontSize: 13,
                color: msg.type === 'system' ? 'var(--text-muted)' : 'var(--text-primary)',
                lineHeight: 1.5,
                fontStyle: msg.type === 'system' ? 'italic' : 'normal',
                wordBreak: 'break-word',
              }}
            >
              {msg.content}
            </p>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {/* Mesaj girişi */}
      <div
        style={{
          padding: '10px 14px',
          borderTop: '1px solid var(--border-subtle)',
          display: 'flex',
          gap: 8,
          alignItems: 'flex-end',
        }}
      >
        <input
          type="text"
          placeholder="Mesaj yaz..."
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && sendMessage()}
          className="input"
          style={{ flex: 1, fontSize: 13, padding: '8px 12px' }}
          id="room-chat-input"
          maxLength={500}
        />
        <button
          onClick={sendMessage}
          className="btn btn-icon btn-primary"
          disabled={!input.trim() || sending}
          id="room-chat-send-btn"
        >
          <Send size={15} />
        </button>
      </div>
    </>
  );
}
