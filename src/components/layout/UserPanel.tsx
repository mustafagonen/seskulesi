'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { AnimatePresence, motion } from 'framer-motion';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  Mic, MicOff, Headphones, HeadphoneOff, PhoneOff, Settings, Zap, Radio, Check, LogIn,
} from 'lucide-react';
import { db } from '@/lib/firebase';
import { useTower } from '@/providers/TowerProvider';
import { useVoiceGlobal } from '@/providers/VoiceProvider';
import { useLoading } from '@/providers/LoadingProvider';
import { useTowerData } from '@/hooks/useTowerData';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { getRoleColor, getRoleLabel, isPremiumUser } from '@/lib/roles';
import { RankBadge } from '@/components/ui/RankBadge';
import { updateUserStatus } from '@/lib/user';
import { syncGameLook } from '@/lib/game-look';
import Tooltip from '@/components/ui/Tooltip';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { ConfirmLeaveModal } from '@/components/room/ConfirmLeaveModal';

type PresenceStatus = 'online' | 'away' | 'dnd' | 'spy' | 'invisible';
type SelectableStatus = 'online' | 'away' | 'dnd' | 'spy';

const STATUS_META: Record<PresenceStatus, { label: string; color: string }> = {
  online:    { label: 'Çevrimiçi',        color: '#10B981' },
  away:      { label: 'Uzakta',           color: '#F59E0B' },
  dnd:       { label: 'Rahatsız Etmeyin', color: '#EF4444' },
  spy:       { label: 'Görünmez',         color: '#A855F7' },
  invisible: { label: 'Görünmez',         color: '#A855F7' },
};

const STATUS_OPTIONS: SelectableStatus[] = ['online', 'away', 'dnd', 'spy'];

interface UserPanelProps {
  /** rail: masaüstü ikon menüsünün alt kısmı · stack: mobil çekmece altı (dikey liste) */
  layout?: 'rail' | 'stack';
}

/**
 * Eski ikinci sidebar'ın alt kullanıcı panelinin yeni yeri — sol menünün en altı.
 * Kimlik + çevrimiçi durumu, (odaya bağlıyken ve oda sayfası dışındayken) ses kontrolleri,
 * profil ayarları ve tema.
 */
export function UserPanel({ layout = 'rail' }: UserPanelProps) {
  const { data: session } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const { activeTowerId } = useTower();
  const { rooms, userMember } = useTowerData(activeTowerId);
  const { showLoading, hideLoading } = useLoading();
  const {
    activeRoomId, participants, isMuted, setIsMuted, isDeafened, setIsDeafened, leaveRoom,
  } = useVoiceGlobal();

  const [status, setStatus] = useState<PresenceStatus>('online');
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [menuPos, setMenuPos] = useState<{ left: number; bottom: number } | null>(null);
  const avatarBtnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const userId = session?.user?.id || session?.user?.email || '';
  const isGuest = session?.user?.id?.startsWith('guest_') || (session?.user as { isGuest?: boolean } | undefined)?.isGuest;
  const userIsSpeaking = participants.find(p => p.identity === session?.user?.id)?.isSpeaking;

  // Kullanıcının Firestore'daki durumunu gerçek zamanlı dinle
  useEffect(() => {
    if (!db || !userId || userId.startsWith('guest_')) return;
    const unsub = onSnapshot(doc(db, 'users', userId), (snap) => {
      const data = snap.data();
      if (data?.status) setStatus(data.status);
      if (data) syncGameLook(userId, data.settings?.gameLook);
    });
    return () => unsub();
  }, [userId]);

  // Açılır menü: dışarı tıklama / Escape ile kapanır
  useEffect(() => {
    if (!menuPos) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (menuRef.current?.contains(t) || avatarBtnRef.current?.contains(t)) return;
      setMenuPos(null);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuPos(null); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuPos]);

  const applyStatus = async (next: SelectableStatus) => {
    setStatus(next);
    if (userId && !isGuest) {
      await updateUserStatus(userId, next).catch(console.error);
    }
  };

  const cycleStatus = () => {
    const current: SelectableStatus = status === 'invisible' ? 'spy' : status;
    const next = STATUS_OPTIONS[(STATUS_OPTIONS.indexOf(current) + 1) % STATUS_OPTIONS.length];
    void applyStatus(next);
  };

  const toggleMenu = () => {
    if (menuPos) { setMenuPos(null); return; }
    const rect = avatarBtnRef.current?.getBoundingClientRect();
    if (!rect) return;
    setMenuPos({ left: rect.right + 10, bottom: Math.max(8, window.innerHeight - rect.bottom) });
  };

  const confirmLeave = () => {
    const target = activeTowerId ? `/tower/${activeTowerId}` : '/lobby';
    setShowLeaveConfirm(false);
    if (pathname === target) {
      // Zaten hedef sayfadayız: yol değişmeyecek, kısa bir katman yeter
      showLoading('Odadan Ayrılıyor...');
      leaveRoom();
      setTimeout(hideLoading, 350);
      return;
    }
    showLoading('Odadan Ayrılıyor...', { hideOnRouteChange: true });
    leaveRoom();
    router.push(target);
  };

  const isStack = layout === 'stack';
  // Oda sayfasının kendi kontrol çubuğu var; orada ses kontrollerini tekrar etmiyoruz.
  const onRoomPage = pathname.startsWith('/room/');
  const showVoiceControls = !!activeRoomId && (!onRoomPage || isStack);
  const activeRoom = activeRoomId ? rooms.find(r => r.id === activeRoomId) : undefined;

  const accent = 'var(--accent-primary)';
  const statusColor = userIsSpeaking ? '#22D3EE' : STATUS_META[status].color;
  const statusLabel = userIsSpeaking ? 'Konuşuyor' : STATUS_META[status].label;
  const role = userMember?.role || 'cadet';
  const roleColor = getRoleColor(role, session?.user?.email);
  const roleLabel = getRoleLabel(role, session?.user?.email);
  const displayName = session?.user?.nickname || session?.user?.name || 'Cadet';

  /* ---------------- Oturum yok ---------------- */
  if (!session) {
    if (isStack) {
      return (
        <div className="bottom-bar stack">
          <Link href="/login" className="btn btn-primary btn-sm" style={{ flex: 1 }}>Giriş Yap</Link>
          <ThemeToggle style={{ width: '100%' }} />
        </div>
      );
    }
    return (
      <div className="rail-user-panel">
        <Link href="/login" className="rail-item rail" title="Giriş Yap">
          <span className="rail-item-icon"><LogIn size={20} strokeWidth={2.2} /></span>
          <span className="rail-item-label">Giriş Yap</span>
        </Link>
        <ThemeToggle style={{ width: 44 }} />
      </div>
    );
  }

  /* ---------------- Mobil çekmece (dikey) ---------------- */
  if (isStack) {
    return (
      <div className="bottom-bar stack">
        <div className="bottom-bar-group bottom-bar-user">
          <Link href="/profile" className="bottom-bar-identity" style={{ ['--tower-color' as string]: accent }}>
            <span className="bottom-bar-avatar">
              <UserAvatar seed={userId || displayName} name={displayName} email={session.user?.email} />
              <span className="bottom-bar-status-dot" style={{ background: statusColor, boxShadow: `0 0 6px ${statusColor}AA` }} />
            </span>
            <span className="bottom-bar-identity-text">
              <span className="bottom-bar-name">
                {displayName}
                {isPremiumUser(session.user?.email) && <Zap size={11} color="#F59E0B" fill="#F59E0B" style={{ flexShrink: 0 }} />}
              </span>
              <span className="bottom-bar-role" style={{ color: roleColor, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                {roleLabel && <span>{roleLabel}</span>}
                <RankBadge userId={userId} email={session.user?.email} variant="text" />
              </span>
            </span>
          </Link>
          <button
            onClick={cycleStatus}
            className="bottom-bar-status-pill"
            style={{ color: statusColor, borderColor: `${statusColor}44` }}
            aria-label="Çevrimiçi durumunu değiştir"
          >
            <span className="bottom-bar-status-pill-dot" style={{ background: statusColor }} />
            {statusLabel}
          </button>
        </div>

        {showVoiceControls && (
          <div className="bottom-bar-group bottom-bar-voice">
            <Link href={`/room/${activeRoomId}`} className="bottom-bar-room-pill" title="Odaya dön">
              <Radio size={13} className="bottom-bar-room-pulse" />
              <span>{activeRoom?.name || 'Sesli Oda'}</span>
            </Link>
            <button onClick={() => setIsMuted(!isMuted)} className={`bottom-bar-icon-btn ${isMuted ? 'danger' : ''}`} aria-label="Mikrofon">
              {isMuted ? <MicOff size={16} /> : <Mic size={16} />}
            </button>
            <button onClick={() => setIsDeafened(!isDeafened)} className={`bottom-bar-icon-btn ${isDeafened ? 'danger' : ''}`} aria-label="Ses">
              {isDeafened ? <HeadphoneOff size={16} /> : <Headphones size={16} />}
            </button>
            <button onClick={() => setShowLeaveConfirm(true)} className="bottom-bar-icon-btn danger" aria-label="Odadan çık">
              <PhoneOff size={16} />
            </button>
          </div>
        )}

        <div className="bottom-bar-group bottom-bar-tools">
          <Link href="/profile" className="bottom-bar-icon-btn" aria-label="Profil Ayarları"><Settings size={16} /></Link>
          <ThemeToggle style={{ width: '100%' }} />
        </div>

        <AnimatePresence>
          {showLeaveConfirm && (
            <ConfirmLeaveModal onConfirm={confirmLeave} onCancel={() => setShowLeaveConfirm(false)} />
          )}
        </AnimatePresence>
      </div>
    );
  }

  /* ---------------- Masaüstü rail (alt kısım) ---------------- */
  return (
    <div className="rail-user-panel" style={{ ['--tower-color' as string]: accent }}>
      {/* Odaya bağlıyken (oda sayfası dışında) kompakt ses kontrolleri */}
      {showVoiceControls && (
        <div className="rail-voice">
          <Tooltip content={`${activeRoom?.name || 'Sesli Oda'} · Odaya dön`} position="right">
            <Link href={`/room/${activeRoomId}`} className="rail-voice-room">
              <Radio size={12} className="bottom-bar-room-pulse" />
              <span>{activeRoom?.name || 'Sesli Oda'}</span>
            </Link>
          </Tooltip>
          <div className="rail-voice-btns">
            <Tooltip content={isMuted ? 'Mikrofonu aç' : 'Mikrofonu kapat'} position="right">
              <button onClick={() => setIsMuted(!isMuted)} className={`rail-voice-btn ${isMuted ? 'danger' : ''}`} id="rail-mute-btn" aria-label="Mikrofon">
                {isMuted ? <MicOff size={13} /> : <Mic size={13} />}
              </button>
            </Tooltip>
            <Tooltip content={isDeafened ? 'Sesi aç' : 'Sesi kapat'} position="right">
              <button onClick={() => setIsDeafened(!isDeafened)} className={`rail-voice-btn ${isDeafened ? 'danger' : ''}`} id="rail-deafen-btn" aria-label="Ses">
                {isDeafened ? <HeadphoneOff size={13} /> : <Headphones size={13} />}
              </button>
            </Tooltip>
            <Tooltip content="Odadan Çık" position="right">
              <button onClick={() => setShowLeaveConfirm(true)} className="rail-voice-btn danger" aria-label="Odadan çık">
                <PhoneOff size={13} />
              </button>
            </Tooltip>
          </div>
        </div>
      )}

      {/* Avatar + durum → tıklayınca kullanıcı menüsü */}
      <button
        ref={avatarBtnRef}
        onClick={toggleMenu}
        className={`rail-user ${menuPos ? 'open' : ''}`}
        style={{ ['--status-color' as string]: statusColor }}
        aria-label="Kullanıcı menüsü"
        aria-haspopup="menu"
        aria-expanded={!!menuPos}
        title={displayName}
      >
        <span className="rail-user-avatar">
          <UserAvatar seed={userId || displayName} name={displayName} email={session.user?.email} />
        </span>
        <span className="rail-user-status-label" style={{ color: statusColor }}>{statusLabel}</span>
      </button>

      <AnimatePresence>
        {menuPos && (
          <motion.div
            ref={menuRef}
            role="menu"
            className="rail-user-menu"
            style={{ left: menuPos.left, bottom: menuPos.bottom }}
            initial={{ opacity: 0, scale: 0.96, x: -6 }}
            animate={{ opacity: 1, scale: 1, x: 0 }}
            exit={{ opacity: 0, scale: 0.96, x: -6 }}
            transition={{ duration: 0.16, ease: [0.4, 0, 0.2, 1] }}
          >
            <Link href="/profile" className="rail-user-menu-head" onClick={() => setMenuPos(null)}>
              <span className="rail-user-menu-avatar"><UserAvatar seed={userId || displayName} name={displayName} email={session.user?.email} /></span>
              <span className="rail-user-menu-identity">
                <span className="rail-user-menu-name">
                  {displayName}
                  {isPremiumUser(session.user?.email) && <Zap size={11} color="#F59E0B" fill="#F59E0B" style={{ flexShrink: 0 }} />}
                </span>
                <span className="rail-user-menu-role" style={{ color: roleColor, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  {roleLabel && <span>{roleLabel}</span>}
                  <RankBadge userId={userId} email={session.user?.email} variant="text" />
                </span>
              </span>
            </Link>

            <div className="rail-user-menu-section">Durum</div>
            {STATUS_OPTIONS.map((opt) => {
              const meta = STATUS_META[opt];
              const selected = (status === 'invisible' ? 'spy' : status) === opt;
              return (
                <button
                  key={opt}
                  role="menuitemradio"
                  aria-checked={selected}
                  className={`rail-user-menu-item ${selected ? 'selected' : ''}`}
                  onClick={() => { void applyStatus(opt); setMenuPos(null); }}
                >
                  <span className="rail-user-menu-dot" style={{ background: meta.color, boxShadow: `0 0 6px ${meta.color}88` }} />
                  <span style={{ flex: 1 }}>{meta.label}</span>
                  {selected && <Check size={14} />}
                </button>
              );
            })}

            <div className="rail-user-menu-divider" />

            <Link href="/profile" role="menuitem" className="rail-user-menu-item" onClick={() => setMenuPos(null)}>
              <Settings size={15} />
              <span style={{ flex: 1 }}>Profil & Ayarlar</span>
            </Link>

            <div className="rail-user-menu-item static">
              <span style={{ flex: 1 }}>Tema</span>
              <ThemeToggle style={{ width: 40 }} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showLeaveConfirm && (
          <ConfirmLeaveModal onConfirm={confirmLeave} onCancel={() => setShowLeaveConfirm(false)} />
        )}
      </AnimatePresence>
    </div>
  );
}
