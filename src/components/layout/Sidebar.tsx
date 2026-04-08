'use client';

import { useState, useEffect, useRef } from 'react';
import { useSession, signOut } from 'next-auth/react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import Image from 'next/image';
import {
  Hash, MessageSquare, Plus, LogOut, Settings, PhoneOff,
  Mic, MicOff, Headphones, HeadphoneOff, Circle, Zap, Castle,
  Radio, Play, Activity, Compass, Building
} from 'lucide-react';
import { useTower } from '@/providers/TowerProvider';
import { db } from '@/lib/firebase';
import { collection, query, where, onSnapshot, orderBy, doc } from 'firebase/firestore';
import type { Room, Tower, InnerGarden, RoomPresence } from '@/types';
import { Logo } from '@/components/ui/Logo';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { getInitials } from '@/lib/utils';
import { CreateRoomModal } from '@/components/room/CreateRoomModal';
import { CreateGardenModal } from '@/components/tower/CreateGardenModal';
import Tooltip from '@/components/ui/Tooltip';
import { isSuper, hasPermission, getRoleColor, getRoleLabel, isPremiumUser } from '@/lib/roles';
import { useVoiceGlobal } from '@/providers/VoiceProvider';
import { ConfirmLeaveModal } from '@/components/room/ConfirmLeaveModal';

interface SidebarProps {
  activeRoom?: string;
}

export function Sidebar({ activeRoom }: SidebarProps) {
  const { data: session } = useSession();
  const { activeTowerId, setActiveTowerId, joinedTowers } = useTower();
  const pathname = usePathname();
  const router = useRouter();
  
  const { activeRoomId, participants, isMuted, setIsMuted, isDeafened, setIsDeafened, leaveRoom } = useVoiceGlobal();
  const [pendingRoomId, setPendingRoomId] = useState<string | null>(null);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [tower, setTower] = useState<Tower | null>(null);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [innerGardens, setInnerGardens] = useState<InnerGarden[]>([]);
  const [showCreateRoom, setShowCreateRoom] = useState(false);
  const [showCreateGarden, setShowCreateGarden] = useState(false);
  const [userMember, setUserMember] = useState<any>(null);
  const [status, setStatus] = useState<'online' | 'away' | 'spy'>('online');
  const [roomPresences, setRoomPresences] = useState<RoomPresence[]>([]);

  const userIsSpeaking = participants.find(p => p.identity === session?.user?.id)?.isSpeaking;

  const cycleStatus = () => {
    const sequence: Array<'online' | 'away' | 'spy'> = ['online', 'away', 'spy'];
    const next = sequence[(sequence.indexOf(status) + 1) % sequence.length];
    setStatus(next);
  };

  const canCreate = activeTowerId && hasPermission(userMember?.role || 'cadet', 'create_room', session?.user?.email);

  // Aktif kule bilgilerini ve odalarını getir
  useEffect(() => {
    if (!activeTowerId) {
      setTower(null);
      setRooms([]);
      return;
    }

    // Kule detaylarını al
    const towerQuery = query(collection(db, 'towers'), where('id', '==', activeTowerId));
    const unsubTower = onSnapshot(towerQuery, (snap) => {
      if (!snap.empty) setTower(snap.docs[0].data() as Tower);
    });

    // Kuleye ait odaları al
    const roomsQuery = query(
      collection(db, 'rooms'),
      where('towerId', '==', activeTowerId)
    );
    const unsubRooms = onSnapshot(roomsQuery, (snap) => {
      const data = snap.docs.map(d => d.data() as Room);
      // En yeni odayı en üstte göster (Bellekte sıralama)
      const sorted = data.sort((a, b) => 
        (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)
      );
      setRooms(sorted);
    });

    // Kuleye ait iç bahçeleri al
    const gardensQuery = query(
      collection(db, 'innerGardens'),
      where('towerId', '==', activeTowerId)
    );
    const unsubGardens = onSnapshot(gardensQuery, (snap) => {
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() } as InnerGarden));
      setInnerGardens(data.sort((a, b) => 
        (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)
      ));
    });

    return () => {
      unsubTower();
      unsubRooms();
      unsubGardens();
    };
  }, [activeTowerId]);

  // Fetch user role for permission check
  useEffect(() => {
    if (activeTowerId && (session?.user?.id || session?.user?.email)) {
      const userId = session.user.id || session.user.email || '';
      const memberId = `${activeTowerId}_${userId}`;
      const unsub = onSnapshot(doc(db, 'towerMembers', memberId), (snap) => {
        if (snap.exists()) setUserMember(snap.data());
      });
      return () => unsub();
    }
  }, [activeTowerId, session]);

  // Listen to all room presences in the tower
  useEffect(() => {
    if (!activeTowerId || !userMember) {
      setRoomPresences([]);
      return;
    }

    const q = query(
      collection(db, 'roomPresences'),
      where('towerId', '==', activeTowerId)
    );

    const unsub = onSnapshot(q, (snap) => {
      setRoomPresences(snap.docs.map(d => d.data() as RoomPresence));
    });

    return () => unsub();
  }, [activeTowerId, userMember]);

  const navItems = [
    { href: '/lobby', icon: Hash, label: 'Keşfet' },
    { href: '/messages', icon: MessageSquare, label: 'Mesajlar', loginRequired: true },
  ];

  return (
    <aside className="sidebar">
      {/* Tower/Lobby Header */}
      <div
        style={{
          padding: '16px 16px 12px',
          borderBottom: '1px solid var(--border-subtle)',
          minHeight: 60,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}
      >
        {!activeTowerId ? (
          <Link href="/" style={{ display: 'block' }}>
            <Logo size="sm" />
          </Link>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
             <Castle size={20} color={tower?.bannerColor || 'var(--accent-primary)'} />
             <h2 style={{ 
               fontFamily: 'Outfit, sans-serif', 
               fontSize: '1rem', 
               fontWeight: 800,
               overflow: 'hidden',
               textOverflow: 'ellipsis',
               whiteSpace: 'nowrap',
               color: 'var(--text-primary)'
             }}>
               {tower?.name || 'Yükleniyor...'}
             </h2>
          </div>
        )}
      </div>

      {/* Mobile Tower List - Horizontal Swiping (Only visible inside Drawer on Mobile) */}
      <div 
        className="show-on-mobile"
        style={{
          display: 'none', // Hidden by media query
          padding: '12px 16px',
          background: 'var(--bg-secondary)',
          borderBottom: '1px solid var(--border-subtle)',
          overflowX: 'auto',
          gap: 12,
          alignItems: 'center',
          msOverflowStyle: 'none',
          scrollbarWidth: 'none',
        }}
        id="mobile-tower-list"
      >
        <SidebarTowerItem
          active={activeTowerId === null}
          onClick={() => setActiveTowerId(null)}
          icon={<Compass size={20} />}
          label="Keşfet"
          color="var(--accent-primary)"
        />
        
        {joinedTowers.map((t) => (
          <SidebarTowerItem
            key={t.id}
            active={activeTowerId === t.id}
            onClick={() => setActiveTowerId(t.id)}
            label={t.name}
            color={t.bannerColor || 'var(--accent-primary)'}
            initials={(t.shortName || t.name).substring(0, 2).toUpperCase()}
          />
        ))}
      </div>

      {/* Navigasyon / Oda Listesi */}
      <nav style={{ padding: '8px 8px', flex: 1, overflowY: 'auto' }}>
        {!activeTowerId ? (
          // Global Discovery Nav
          navItems.map((item) => {
            if (item.loginRequired && !session) return null;
            const isActive = pathname.startsWith(item.href);
            return (
              <SidebarNavLink key={item.href} item={item} isActive={isActive} />
            );
          })
        ) : (
          // Tower Specific Room List
          <>
            {/* Kule Fuayesi (Genel Sayfa) */}
            <Link
              href={`/tower/${activeTowerId}`}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '12px 12px',
                borderRadius: 14,
                marginBottom: 4,
                marginTop: 12,
                fontSize: 14,
                fontWeight: pathname === `/tower/${activeTowerId}` ? 900 : 700,
                color: pathname === `/tower/${activeTowerId}` ? 'var(--accent-primary)' : 'var(--text-primary)',
                background: pathname === `/tower/${activeTowerId}` ? 'var(--accent-primary-muted)' : 'transparent',
                border: `1px solid ${pathname === `/tower/${activeTowerId}` ? 'var(--accent-primary-muted)' : 'transparent'}`,
                transition: 'all 0.2s ease',
                textDecoration: 'none',
                boxShadow: pathname === `/tower/${activeTowerId}` ? '0 4px 12px rgba(0,0,0,0.1)' : 'none',
              }}
            >
              <Castle size={18} />
              <span style={{ letterSpacing: '0.02em' }}>Fuaye</span>
            </Link>

            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '8px 12px',
              marginTop: 8,
              marginBottom: 4,
            }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Metin Kanalları
              </span>
              {canCreate && (
                <Tooltip content="İç Bahçe Kur" position="top">
                  <button 
                    onClick={() => setShowCreateGarden(true)}
                    className="btn btn-ghost btn-icon" 
                    style={{ width: 28, height: 28 }}
                  >
                    <Plus size={20} />
                  </button>
                </Tooltip>
              )}
            </div>

            {innerGardens.map((garden) => {
              const isActive = pathname === `/tower/${activeTowerId}/garden/${garden.id}`;
              return (
                <Link
                  key={garden.id}
                  href={`/tower/${activeTowerId}/garden/${garden.id}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '10px 12px',
                    borderRadius: 14,
                    marginBottom: 4,
                    fontSize: 14,
                    fontWeight: isActive ? 700 : 500,
                    color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
                    background: isActive ? 'var(--sidebar-active)' : 'transparent',
                    border: isActive ? '1px solid rgba(16,185,129,0.4)' : '1px solid transparent',
                    boxShadow: isActive ? '0 4px 15px rgba(16,185,129,0.2), 0 0 10px rgba(16,185,129,0.1)' : 'none',
                    transition: 'all 0.2s ease',
                    textDecoration: 'none',
                  }}
                >
                  <MessageSquare size={15} color={isActive ? '#10B981' : 'var(--text-muted)'} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {garden.name}
                  </span>
                </Link>
              );
            })}
            
            {innerGardens.length === 0 && (
              <div style={{ padding: '8px 12px', opacity: 0.5 }}>
                <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>Henüz kanal yok.</p>
              </div>
            )}

            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '8px 12px',
              marginTop: 16,
              marginBottom: 4,
            }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Sesli Kanallar
              </span>
              {canCreate && (
                <Tooltip content="Oda Oluştur" position="top">
                  <button 
                    onClick={() => setShowCreateRoom(true)}
                    className="btn btn-ghost btn-icon" 
                    style={{ width: 28, height: 28 }}
                  >
                    <Plus size={20} />
                  </button>
                </Tooltip>
              )}
            </div>

            {rooms.map((room) => {
              const isActiveRoute = pathname.includes(`/room/${room.id}`);
              const isVoiceConnected = activeRoomId === room.id;
              const hasParticipants = (room.activeParticipants || 0) > 0;
              
              return (
                <div key={room.id} style={{ marginBottom: 6 }}>
                  <Link
                    href={`/room/${room.id}`}
                    onClick={(e) => {
                      if (activeRoomId && activeRoomId !== room.id) {
                        e.preventDefault();
                        setPendingRoomId(room.id);
                      }
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 12px',
                      borderRadius: 14,
                      fontSize: 14,
                      fontWeight: isActiveRoute ? 800 : 600,
                      color: isActiveRoute ? 'black' : 'var(--text-primary)',
                      background: isActiveRoute ? 'linear-gradient(135deg, var(--accent-primary) 0%, var(--accent-primary-hover) 100%)' : 'var(--bg-elevated)',
                      border: isActiveRoute ? '1px solid var(--accent-primary)' : '1px solid var(--border-subtle)',
                      transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                      textDecoration: 'none',
                      position: 'relative',
                      overflow: 'hidden',
                      boxShadow: isActiveRoute ? '0 8px 24px rgba(245,158,11,0.3)' : '0 2px 8px rgba(0,0,0,0.05)',
                      transform: isActiveRoute ? 'scale(1.02)' : 'none'
                    }}
                    className="sidebar-room-card"
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                      <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: 26,
                        height: 26,
                        borderRadius: 8,
                        background: (isActiveRoute || isVoiceConnected) ? 'rgba(0,0,0,0.1)' : 'var(--bg-surface)',
                        color: isActiveRoute ? 'black' : ((isVoiceConnected) ? 'var(--accent-primary)' : 'var(--text-secondary)'),
                        boxShadow: isActiveRoute ? 'none' : 'inset 0 2px 4px rgba(0,0,0,0.2)'
                      }}>
                        <Building size={16} />
                      </div>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {room.name}
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      {hasParticipants && !isVoiceConnected && (
                        <div style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                          padding: '2px 6px',
                          background: 'rgba(16,185,129,0.1)',
                          color: '#10B981',
                          borderRadius: 6,
                          fontSize: 10,
                          fontWeight: 700
                        }}>
                          <div className="status-dot online" style={{ width: 4, height: 4 }} />
                          {room.activeParticipants}
                        </div>
                      )}
                    </div>
                  </Link>

                  {/* Connected Participants List List under the room */}
                  {userMember && roomPresences.some(p => p.roomId === room.id) && (
                    <div style={{ 
                      marginTop: 4, 
                      paddingLeft: 16, 
                      display: 'flex', 
                      flexDirection: 'column', 
                      gap: 4 
                    }}>
                      {roomPresences.filter(p => p.roomId === room.id).map(p => (
                        <div key={p.id} style={{ 
                          display: 'flex', 
                          alignItems: 'center', 
                          gap: 8,
                          padding: '4px 8px',
                          borderRadius: 8,
                          background: 'rgba(255,255,255,0.02)'
                        }}>
                          <div style={{
                            width: 24, height: 24,
                            borderRadius: '50%',
                            background: 'var(--accent-primary)',
                            color: '#000',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 10,
                            fontWeight: 800,
                            position: 'relative',
                            boxShadow: p.isSpeaking ? '0 0 8px var(--accent-primary)' : 'none',
                            border: p.isSpeaking ? '2px solid #22D3EE' : 'none'
                          }}>
                            {getInitials(p.name)}
                            {p.isMuted && (
                              <div style={{
                                position: 'absolute',
                                bottom: -2, right: -2,
                                background: 'var(--color-danger)',
                                borderRadius: '50%',
                                padding: 1,
                                border: '1px solid var(--bg-surface)'
                              }}>
                                <MicOff size={8} color="#fff" />
                              </div>
                            )}
                          </div>
                          <span style={{ 
                            fontSize: 12, 
                            color: p.isSpeaking ? '#22D3EE' : 'var(--text-secondary)',
                            fontWeight: p.isSpeaking ? 700 : 500,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap'
                          }}>
                            {p.name}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            
            {rooms.length === 0 && (
              <div style={{ padding: '8px 12px', opacity: 0.5 }}>
                <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>Henüz kanal yok.</p>
              </div>
            )}
          </>
        )}

        {!session && !activeTowerId && (
          <>
            <div style={{ margin: '12px 0', borderTop: '1px solid var(--border-subtle)' }} />
            <Link
              href="/quick"
              id="sidebar-quick-room-btn"
              className="btn btn-primary btn-sm"
              style={{
                width: '100%',
                justifyContent: 'flex-start',
                gap: 10,
                background: 'var(--accent-primary-muted)',
                color: 'var(--accent-primary)',
                border: '1px solid rgba(245,158,11,0.1)'
              }}
            >
              <Zap size={17} />
              Hızlı Oda Dene
            </Link>
          </>
        )}
      </nav>

      {showCreateRoom && session && activeTowerId && (
        <CreateRoomModal
          onClose={() => setShowCreateRoom(false)}
          userId={session.user?.id || session.user?.email || ''}
          userName={session.user?.name || 'Kullanıcı'}
          towerId={activeTowerId}
          isTowerPublic={tower?.isPublic ?? true}
        />
      )}

      {showCreateGarden && session && activeTowerId && (
        <CreateGardenModal
          onClose={() => setShowCreateGarden(false)}
          userId={session.user?.id || session.user?.email || ''}
          userName={session.user?.name || 'Kullanıcı'}
          towerId={activeTowerId}
        />
      )}

      {/* Alt kullanıcı paneli */}
      <div
        style={{
          borderTop: '1px solid var(--border-subtle)',
          padding: '10px 8px',
          background: 'var(--bg-primary)',
        }}
      >
        {session ? (
          <>
            {/* Kullanıcı bilgisi */}
            <Tooltip content="Profil Ayarları" position="top" style={{ width: '100%' }}>
              <Link
                href="/profile"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '8px',
                  borderRadius: 8,
                  marginBottom: 6,
                  textDecoration: 'none',
                  transition: 'all 0.2s ease',
                }}
                className="sidebar-user-info"
                onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-hover)')}
                onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
              >
                <div style={{ position: 'relative' }}>
                  {/* Advanced Cadet Icon (Dynamic Color + Scanning Glow) */}
                  <div
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: 16,
                      background: 'var(--bg-elevated)',
                      border: `2px solid ${tower?.bannerColor || 'var(--accent-primary)'}`,
                      boxShadow: tower?.bannerColor 
                        ? `0 0 15px ${tower.bannerColor}66, inset 0 0 10px ${tower.bannerColor}44`
                        : `0 0 15px var(--accent-primary-glow), inset 0 0 10px var(--accent-primary-muted)`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 15,
                      fontWeight: 900,
                      color: tower?.bannerColor || 'var(--accent-primary)',
                      fontFamily: 'Outfit, sans-serif',
                      position: 'relative',
                      overflow: 'hidden',
                      transition: 'all 0.4s cubic-bezier(0.4, 0, 0.2, 1)',
                    }}
                    className="animate-glow-pulse"
                  >
                    {/* Internal Scanning Glow Line */}
                    <div style={{
                      position: 'absolute',
                      top: '-100%',
                      left: 0,
                      width: '100%',
                      height: '50%',
                      background: `linear-gradient(to bottom, transparent, ${(tower?.bannerColor || 'var(--accent-primary)')}33, transparent)`,
                      animation: 'scan-line 3s linear infinite',
                      pointerEvents: 'none'
                    }} />

                    {/* Subtle inner border */}
                    <div style={{
                      position: 'absolute',
                      inset: 2,
                      borderRadius: 9,
                      border: '1px solid var(--border-subtle)',
                      pointerEvents: 'none'
                    }} />
                    
                    <span style={{ position: 'relative', zIndex: 2 }}>
                      {getInitials(session.user?.nickname || session.user?.name || 'C')}
                    </span>
                    
                    {/* Status Dot Replacement with dynamic color */}
                    <div style={{
                      position: 'absolute',
                      bottom: -1, right: -1,
                      width: 12, height: 12,
                      borderRadius: '50%',
                      background: 'var(--bg-primary)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      zIndex: 10
                    }}>
                       <div style={{
                         width: 8, height: 8,
                         borderRadius: '50%',
                         background: userIsSpeaking ? '#22D3EE' : 
                                     status === 'spy' ? '#A855F7' :
                                     status === 'away' ? '#F59E0B' : '#10B981',
                         boxShadow: userIsSpeaking ? '0 0 8px #22D3EEAA' : 'none'
                       }} />
                    </div>
                  </div>
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 700,
                      color: 'var(--text-primary)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      letterSpacing: '-0.01em',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4
                    }}
                  >
                    {session.user?.nickname || session.user?.name}
                    {isPremiumUser(session.user.email) && (
                      <Tooltip content="Premium Üye" position="top">
                        <Zap size={12} color="#F59E0B" fill="#F59E0B" style={{ flexShrink: 0 }} />
                      </Tooltip>
                    )}
                  </div>
                  <div style={{ 
                    fontSize: 10, 
                    fontWeight: 800, 
                    color: getRoleColor(userMember?.role || 'cadet', session.user.email),
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    opacity: 0.9,
                    background: 'var(--bg-elevated)',
                    border: `1px solid ${getRoleColor(userMember?.role || 'cadet', session.user.email)}33`,
                    borderRadius: 4,
                    padding: '2px 6px',
                    display: 'inline-block',
                    marginTop: 2,
                    cursor: 'pointer'
                  }}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    cycleStatus();
                  }}
                  >
                    {getRoleLabel(userMember?.role || 'cadet', session.user.email)} • {
                      userIsSpeaking ? <span style={{ color: '#22D3EE' }}>Konuşuyor</span> :
                      status === 'spy' ? <span style={{ color: '#A855F7' }}>Casus Modu</span> :
                      status === 'away' ? <span style={{ color: '#F59E0B' }}>Uzakta</span> :
                      <span style={{ color: '#10B981' }}>Çevrimiçi</span>
                    }
                  </div>
                </div>
              </Link>
            </Tooltip>

            {/* Ses kontrolleri + ayarlar */}
            <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
              <Tooltip content={isMuted ? 'Mikrofonu aç' : 'Mikrofonu kapat'} position="top" style={{ flex: 1 }}>
                <button
                  onClick={() => setIsMuted(!isMuted)}
                  className="btn btn-icon btn-ghost"
                  id="sidebar-mute-btn"
                  style={{ width: '100%' }}
                >
                  {isMuted ? <MicOff size={15} color="var(--color-danger)" /> : <Mic size={15} />}
                </button>
              </Tooltip>
              <Tooltip content={isDeafened ? 'Sesi aç' : 'Sesi kapat'} position="top" style={{ flex: 1 }}>
                <button
                  onClick={() => setIsDeafened(!isDeafened)}
                  className="btn btn-icon btn-ghost"
                  id="sidebar-deafen-btn"
                  style={{ width: '100%' }}
                >
                  {isDeafened ? <HeadphoneOff size={15} color="var(--color-danger)" /> : <Headphones size={15} />}
                </button>
              </Tooltip>
              <Tooltip content="Profil Ayarları" position="top" style={{ flex: 1 }}>
                <Link
                  href="/profile"
                  className="btn btn-icon btn-ghost"
                  style={{ width: '100%', display: 'flex' }}
                >
                  <Settings size={15} />
                </Link>
              </Tooltip>
              {activeRoomId && (
                <Tooltip content="Odadan Çık" position="top" style={{ flex: 1 }}>
                  <button
                    onClick={() => setShowLeaveConfirm(true)}
                    className="btn btn-icon btn-ghost"
                    style={{ width: '100%' }}
                  >
                    <PhoneOff size={15} color="var(--color-danger)" />
                  </button>
                </Tooltip>
              )}
              <ThemeToggle style={{ flex: 1 }} />
            </div>
          </>
        ) : (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <Link href="/login" className="btn btn-primary btn-sm" style={{ flex: 1 }}>
              Giriş Yap
            </Link>
            <ThemeToggle />
          </div>
        )}
      </div>

      {showLeaveConfirm && (
        <ConfirmLeaveModal
          onConfirm={() => {
            leaveRoom();
            setShowLeaveConfirm(false);
          }}
          onCancel={() => setShowLeaveConfirm(false)}
        />
      )}

      {pendingRoomId && (
        <ConfirmLeaveModal
          onConfirm={() => {
            leaveRoom();
            setPendingRoomId(null);
            router.push(`/room/${pendingRoomId}`);
          }}
          onCancel={() => setPendingRoomId(null)}
          title="Oda Değiştirilecek"
          description="Şu anki sesli odanızı terk edip başka bir odaya katılmak istediğinize emin misiniz?"
        />
      )}

      <style dangerouslySetInnerHTML={{__html: `
        .sidebar-room-card:not([style*="linear-gradient"]):hover {
          background: var(--bg-hover) !important;
          border-color: var(--border-default) !important;
          transform: translateY(-1px) scale(1.01) !important;
          box-shadow: 0 4px 12px rgba(0,0,0,0.05) !important;
        }
      `}} />
    </aside>
  );
}

function SidebarNavLink({ item, isActive }: { item: any; isActive: boolean }) {
  return (
    <Link
      href={item.href}
      id={`sidebar-nav-${item.label.toLowerCase()}`}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '10px 12px',
        borderRadius: 8,
        marginBottom: 2,
        fontSize: 14,
        fontWeight: isActive ? 600 : 400,
        color: isActive ? 'var(--accent-primary)' : 'var(--text-secondary)',
        background: isActive ? 'var(--sidebar-active)' : 'transparent',
        transition: 'all 0.15s ease',
        textDecoration: 'none',
      }}
      className="sidebar-nav-link"
    >
      <item.icon size={17} />
      {item.label}
    </Link>
  );
}

function SidebarTowerItem({ active, onClick, icon, initials, label, color }: {
  active: boolean;
  onClick: () => void;
  icon?: React.ReactNode;
  initials?: string;
  label: string;
  color: string;
}) {
  return (
    <div
      onClick={onClick}
      style={{
        width: 44,
        height: 44,
        borderRadius: 12,
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: active ? 'var(--sidebar-active)' : 'var(--bg-surface)',
        color: active ? color : 'var(--text-secondary)',
        border: `2px solid ${active ? color : 'var(--border-subtle)'}`,
        cursor: 'pointer',
        fontSize: 14,
        fontWeight: 800,
        fontFamily: 'Outfit, sans-serif',
        transition: 'all 0.2s ease',
        boxShadow: active ? `0 0 10px ${color}44` : 'none',
      }}
    >
      {icon || initials}
    </div>
  );
}
