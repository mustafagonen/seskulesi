'use client';

import { useState, useEffect, useRef } from 'react';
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
  collection, onSnapshot, query, where, doc, addDoc, serverTimestamp, orderBy, limit
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { RoomMessage } from '@/types';
import { toast } from 'sonner';
import {
  Mic, MicOff, PhoneOff,
  MessageSquare, Shield, Settings, Castle,
  Headphones,
  HeadphoneOff,
} from 'lucide-react';
import { useVoiceGlobal } from '@/providers/VoiceProvider';
import { useLoading } from '@/providers/LoadingProvider';
import { updateUserSettings } from '@/lib/user';
import { KuleliWaveSilhouette } from '@/components/landing/KuleliWaveSilhouette';
import Link from 'next/link';
import { ConfirmLeaveModal } from '@/components/room/ConfirmLeaveModal';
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
  const { showLoading, hideLoading } = useLoading();

  const [userMember, setUserMember] = useState<any>(null);

  const participantName = isGuest ? guestName : (session?.user?.nickname || session?.user?.name || 'Kullanıcı');
  const participantId = isGuest
    ? (typeof window !== 'undefined' ? JSON.parse(sessionStorage.getItem('guestUser') || '{}').id || `guest_${Date.now()}` : `guest_${Date.now()}`)
    : (session?.user?.id || session?.user?.email || `user_${Date.now()}`);

  const userEmail = session?.user?.email;
  const { activeRoomId, joinRoom } = useVoiceGlobal();
  const hasAttemptedJoin = useRef(false);
  const wasConnected = useRef(false);

  useEffect(() => {
    if (token && !activeRoomId && !hasAttemptedJoin.current) {
      joinRoom(roomId, token);
      hasAttemptedJoin.current = true;
    }
  }, [token, activeRoomId, roomId, joinRoom]);

  // Handle disconnects or manual leaves by routing back to tower
  useEffect(() => {
    if (activeRoomId === roomId) {
      wasConnected.current = true;
    } else if (wasConnected.current && !activeRoomId && !loading) {
      if (towerData?.id) {
        router.push(`/tower/${towerData.id}`);
      } else {
        router.push('/lobby');
      }
    }
  }, [activeRoomId, roomId, towerData, loading, router]);

  useEffect(() => {
    if (!isGuest && !userEmail) {
      const currentUrl = encodeURIComponent(`/room/${roomId}`);
      router.push(`/login?callbackUrl=${currentUrl}`);
      return;
    }

    const fetchRoomAndToken = async () => {
      showLoading('Odaya bağlanılıyor...');
      try {
        const minLoad = new Promise(resolve => setTimeout(resolve, 1000));
        const q = query(collection(db, 'rooms'), where('id', '==', roomId));

        onSnapshot(q, (querySnap) => {
          if (!querySnap.empty) {
            const rData = querySnap.docs[0].data();
            setRoomData(rData);

            if (rData.towerId) {
              setActiveTowerId(rData.towerId);
              const towerQuery = query(collection(db, 'towers'), where('id', '==', rData.towerId));
              onSnapshot(towerQuery, (tSnap) => {
                if (!tSnap.empty) setTowerData(tSnap.docs[0].data());
              });

              if (!isGuest) {
                const memberId = `${rData.towerId}_${participantId}`;
                onSnapshot(doc(db, 'towerMembers', memberId), (mSnap) => {
                  if (mSnap.exists()) {
                    const mData = mSnap.data();
                    setUserMember(mData);
                    if (mData.role === 'harbis' && !isSuper(userEmail)) {
                      setError('Bu haksızlık! Harbiş rolünde olduğun için odaya girişin yasaklandı.');
                    }
                  } else {
                    setUserMember({ role: 'cadet' });
                  }
                });
              }
            }
          }
        });

        const res = await fetch('/api/livekit/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ roomName: roomId, participantName, participantId }),
        });

        if (!res.ok) throw new Error('Token alınamadı');
        const data = await res.json();

        await minLoad;
        setToken(data.token);
      } catch (e) {
        setError('Odaya bağlanılamadı. Lütfen tekrar deneyin.');
      } finally {
        setLoading(false);
        hideLoading();
      }
    };

    fetchRoomAndToken();
  }, [roomId, isGuest, participantId, userEmail, participantName, router, showLoading, hideLoading, setActiveTowerId]);

  if (loading) return null; // We use the high-level LoadingProvider

  if (error || !token) {
    return (
      <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24, textAlign: 'center' }}>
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
            <button onClick={() => window.location.reload()} className="btn btn-primary">Tekrar Dene</button>
            <Link href="/lobby" className="btn btn-ghost">Lobiye Dön</Link>
          </>
        )}
      </div>
    );
  }

  if (activeRoomId !== roomId && hasAttemptedJoin.current) {
    return <div style={{ height: '100%', background: 'var(--bg-surface)' }} />;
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
    audioInputs, audioOutputs, refreshDevices, leaveRoom
  } = useVoiceGlobal();
  const { showLoading, hideLoading } = useLoading();
  const { data: session, update } = useSession();
  const router = useRouter();
  const [showDeviceSettings, setShowDeviceSettings] = useState(false);
  const [showConfirmLeave, setShowConfirmLeave] = useState(false);
  const [showChat, setShowChat] = useState(true);
  const deviceSettingsRef = useRef<HTMLDivElement>(null);
  const prevParticipantsRef = useRef<string[]>([]);
  const userSettings = (session?.user as any)?.settings;
  const [noiseSuppression, setNoiseSuppression] = useState(userSettings?.noiseSuppression ?? true);

  // Sound notifications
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
  }, [participants, participantId]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (deviceSettingsRef.current && !deviceSettingsRef.current.contains(event.target as Node)) {
        setShowDeviceSettings(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const copyRoomLink = () => {
    navigator.clipboard.writeText(window.location.href);
    toast.success('Bağlantı kopyalandı.');
  };

  const toggleMute = () => {
    if (userMember?.role === 'sefil' && !isSuper(session?.user?.email)) return;
    setIsMuted(!isMuted);
  };

  const confirmLeave = () => {
    setShowConfirmLeave(false);
    leaveRoom();
    setToken(null);
  };

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border-subtle)', background: 'var(--bg-surface)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--color-success)', animation: 'amberPulse 2s infinite', boxShadow: '0 0 6px var(--color-success)' }} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {towerData && (
              <>
                <Link href={`/tower/${towerData.id}`} style={{ color: 'var(--text-muted)', textDecoration: 'none', fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: 4 }}>
                  <Castle size={14} /> {towerData.name}
                </Link>
                <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>/</span>
              </>
            )}
            <h2 style={{ fontFamily: 'Outfit, sans-serif', fontSize: '1rem', fontWeight: 700 }}>{roomData?.name || roomId}</h2>
          </div>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{participants.length} katılımcı</span>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button onClick={copyRoomLink} className="btn btn-ghost btn-sm">🔗 Linki Paylaş</button>
          <button onClick={() => setShowChat(!showChat)} className="btn btn-icon btn-ghost"><MessageSquare size={16} /></button>
        </div>
      </div>

      <div style={{ flex: 1, overflow: 'hidden', display: 'flex' }}>
        <div style={{ flex: 1, padding: 20, overflowY: 'auto', display: 'flex', flexDirection: 'column', position: 'relative' }}>
          <KuleliWaveSilhouette />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 12, alignContent: 'start' }}>
            {participants.map((participant) => (
              <ParticipantTile key={participant.identity} participant={participant} />
            ))}
          </div>
        </div>
        {showChat && (
          <div style={{ width: 300, borderLeft: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', background: 'var(--bg-surface)', flexShrink: 0 }}>
            <RoomChat roomId={roomId} participantName={participantName} />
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
        <button onClick={() => setShowConfirmLeave(true)} className="btn btn-danger" style={{ padding: '10px 20px' }}><PhoneOff size={16} /> Odadan Ayrıl</button>

        <div ref={deviceSettingsRef} style={{ position: 'relative' }}>
          <button onClick={() => { setShowDeviceSettings(!showDeviceSettings); if (!showDeviceSettings) refreshDevices(); }} className="btn btn-icon btn-ghost" style={{ width: 44, height: 44 }}><Settings size={18} /></button>
          <AnimatePresence>
            {showDeviceSettings && (
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }} style={{ position: 'absolute', bottom: 'calc(100% + 12px)', right: 0, width: 320, background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: 24, padding: 24, boxShadow: '0 20px 40px rgba(0,0,0,0.6)', zIndex: 200 }}>
                <div style={{ display: 'grid', gap: 16 }}>
                  <CustomSelect label="Giriş" value={userSettings?.preferredInputId || (audioInputs.length > 0 ? audioInputs[0].deviceId : '')} onChange={(v: any) => update({ settings: { ...userSettings, preferredInputId: v } })} options={audioInputs.map(d => ({ value: d.deviceId, label: d.label || 'Bilinmeyen Cihaz' }))} />
                  <CustomSelect label="Çıkış" value={userSettings?.preferredOutputId || (audioOutputs.length > 0 ? audioOutputs[0].deviceId : '')} onChange={(v: any) => update({ settings: { ...userSettings, preferredOutputId: v } })} options={audioOutputs.map(d => ({ value: d.deviceId, label: d.label || 'Bilinmeyen Cihaz' }))} />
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

function ParticipantTile({ participant }: { participant: any }) {
  const isSpeaking = participant.isSpeaking;
  const isMuted = !participant.isMicrophoneEnabled;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '16px 12px', borderRadius: 14, background: 'var(--bg-elevated)', border: isSpeaking ? '2px solid var(--accent-primary)' : '2px solid var(--border-subtle)' }}>
      <div style={{ position: 'relative', marginBottom: 10 }}>
        <div style={{ width: 52, height: 52, borderRadius: '50%', background: 'var(--accent-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.1rem', fontWeight: 800, color: '#0c0a09' }}>
          {getInitials(participant.name || participant.identity || '?')}
        </div>
        {isMuted && <div style={{ position: 'absolute', bottom: -2, right: -2, width: 18, height: 18, borderRadius: '50%', background: 'var(--color-danger)', border: '2px solid var(--bg-elevated)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><MicOff size={10} color="#fff" /></div>}
      </div>
      <span style={{ fontSize: 12, fontWeight: 600, color: isSpeaking ? 'var(--accent-primary)' : 'var(--text-primary)', textAlign: 'center', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '100%' }}>{participant.name || participant.identity}</span>
    </div>
  );
}

function RoomChat({ roomId, participantName }: { roomId: string; participantName: string }) {
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const q = query(collection(db, 'rooms', roomId, 'messages'), orderBy('createdAt', 'asc'), limit(100));
    return onSnapshot(q, (snap) => {
      setMessages(snap.docs.map(d => ({ id: d.id, ...d.data() } as RoomMessage)));
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    });
  }, [roomId]);

  const sendMessage = async () => {
    if (!input.trim() || sending) return;
    setSending(true);
    try {
      await addDoc(collection(db, 'rooms', roomId, 'messages'), { roomId, senderName: participantName, content: input.trim(), createdAt: serverTimestamp(), type: 'text' });
      setInput('');
    } finally { setSending(false); }
  };

  return (
    <>
      <div style={{ padding: '12px 14px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', gap: 8 }}><MessageSquare size={15} color="var(--accent-primary)" /><span style={{ fontSize: 13, fontWeight: 600 }}>Sohbet</span></div>
      <div style={{ flex: 1, overflowY: 'auto', padding: '12px 14px' }}>
        {messages.map(msg => (
          <div key={msg.id} style={{ marginBottom: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent-primary)' }}>{msg.senderName}</span>
            </div>
            <p style={{ fontSize: 13, color: 'var(--text-primary)', margin: 0 }}>{msg.content}</p>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
      <div style={{ padding: '10px 14px', borderTop: '1px solid var(--border-subtle)', display: 'flex', gap: 8 }}>
        <input type="text" value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && sendMessage()} placeholder="Mesaj yaz..." style={{ flex: 1, background: 'var(--bg-elevated)', border: 'none', borderRadius: 8, padding: '8px 12px', fontSize: 13, color: 'var(--text-primary)' }} />
      </div>
    </>
  );
}
