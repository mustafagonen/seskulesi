'use client';

import { useState, useEffect } from 'react';
import { useSession, signOut } from 'next-auth/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Image from 'next/image';
import {
  Hash, MessageSquare, Plus, LogOut, Settings,
  Mic, MicOff, Volume2, VolumeX, Circle, Zap, Castle,
  Radio, Play, Activity, Compass
} from 'lucide-react';
import { useTower } from '@/providers/TowerProvider';
import { db } from '@/lib/firebase';
import { collection, query, where, onSnapshot, orderBy } from 'firebase/firestore';
import type { Room, Tower } from '@/types';
import { Logo } from '@/components/ui/Logo';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { getInitials } from '@/lib/utils';
import { CreateRoomModal } from '@/components/room/CreateRoomModal';
import Tooltip from '@/components/ui/Tooltip';

interface SidebarProps {
  activeRoom?: string;
}

export function Sidebar({ activeRoom }: SidebarProps) {
  const { data: session } = useSession();
  const { activeTowerId, setActiveTowerId } = useTower();
  const pathname = usePathname();
  const [isMuted, setIsMuted] = useState(false);
  const [isDeafened, setIsDeafened] = useState(false);
  const [tower, setTower] = useState<Tower | null>(null);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [showCreateRoom, setShowCreateRoom] = useState(false);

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

    return () => {
      unsubTower();
      unsubRooms();
    };
  }, [activeTowerId]);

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
          background: 'rgba(0,0,0,0.15)',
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
        
        {(() => {
          const { joinedTowers, publicTowers } = useTower();
          const allVisible = [...publicTowers];
          joinedTowers.forEach(jt => {
            if (!allVisible.find(p => p.id === jt.id)) {
              allVisible.push(jt);
            }
          });

          return allVisible.map((t) => (
            <SidebarTowerItem
              key={t.id}
              active={activeTowerId === t.id}
              onClick={() => setActiveTowerId(t.id)}
              label={t.name}
              color={t.bannerColor || 'var(--accent-primary)'}
              initials={(t.shortName || t.name).substring(0, 2).toUpperCase()}
            />
          ));
        })()}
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
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '8px 12px',
              marginBottom: 4,
            }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Sesli Kanallar
              </span>
              {session && (
                <Tooltip content="Oda Oluştur" position="top">
                  <button 
                    onClick={() => setShowCreateRoom(true)}
                    className="btn btn-ghost btn-icon" 
                    style={{ width: 24, height: 24 }}
                  >
                    <Plus size={14} />
                  </button>
                </Tooltip>
              )}
            </div>

            {rooms.map((room) => {
              const isActive = pathname.includes(`/room/${room.id}`);
              const hasParticipants = (room.activeParticipants || 0) > 0;
              
              return (
                <Link
                  key={room.id}
                  href={`/room/${room.id}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '10px 12px',
                    borderRadius: 14,
                    marginBottom: 6,
                    fontSize: 14,
                    fontWeight: isActive ? 700 : 500,
                    color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
                    background: isActive ? 'var(--bg-active)' : 'transparent',
                    border: `1px solid ${isActive ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
                    transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
                    textDecoration: 'none',
                    position: 'relative',
                    overflow: 'hidden',
                    boxShadow: isActive ? '0 8px 20px rgba(0,0,0,0.3)' : 'none',
                  }}
                  className="sidebar-room-card"
                  onMouseEnter={(e) => {
                    if (!isActive) {
                      e.currentTarget.style.background = 'var(--sidebar-hover)';
                      e.currentTarget.style.transform = 'translateY(-1px)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (!isActive) {
                      e.currentTarget.style.background = 'rgba(255,255,255,0.02)';
                      e.currentTarget.style.transform = 'translateY(0)';
                    }
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                    {/* Icon with dynamic state */}
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: 24,
                      height: 24,
                      borderRadius: 8,
                      background: isActive ? 'var(--accent-primary-muted)' : 'var(--sidebar-hover)',
                      color: isActive ? 'var(--accent-primary)' : 'var(--text-muted)',
                    }} className={isActive ? 'animate-glow-pulse' : ''}>
                      {isActive ? <Radio size={15} /> : <Hash size={15} />}
                    </div>
                    
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {room.name}
                    </span>
                  </div>

                  {/* Activity Indicators */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {hasParticipants && (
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
                    {isActive && (
                      <div style={{
                        width: 4,
                        height: 16,
                        background: 'var(--accent-primary)',
                        borderRadius: 2,
                        marginLeft: 4
                      }} />
                    )}
                  </div>
                </Link>
              );
            })}
            
            {rooms.length === 0 && (
              <div style={{ padding: '20px 12px', textAlign: 'center', opacity: 0.5 }}>
                <p style={{ fontSize: 12 }}>Bu kulede henüz oda yok.</p>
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
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '8px',
                borderRadius: 8,
                marginBottom: 6,
              }}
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
                    {getInitials(session.user?.name || 'C')}
                  </span>
                </div>
                <span className="status-dot online" style={{ 
                  bottom: -2, 
                  right: -2, 
                  border: '2px solid var(--bg-primary)',
                  zIndex: 3,
                  width: 10,
                  height: 10,
                  background: tower?.bannerColor || '#10B981' // Sync dot color too? User might prefer 
                }} />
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
                    letterSpacing: '-0.01em'
                  }}
                >
                  {session.user?.name}
                </div>
                <div style={{ 
                  fontSize: 10, 
                  fontWeight: 800, 
                  color: tower?.bannerColor || 'var(--accent-primary)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  opacity: 0.8
                }}>
                  Cadet • Çevrimiçi
                </div>
              </div>
            </div>

            {/* Ses kontrolleri + ayarlar */}
            <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
              <Tooltip content={isMuted ? 'Mikrofonu aç' : 'Mikrofonu kapat'} position="top">
                <button
                  onClick={() => setIsMuted(!isMuted)}
                  className="btn btn-icon btn-ghost"
                  id="sidebar-mute-btn"
                  style={{ flex: 1 }}
                >
                  {isMuted ? <MicOff size={15} color="var(--color-danger)" /> : <Mic size={15} />}
                </button>
              </Tooltip>
              <Tooltip content={isDeafened ? 'Sesi aç' : 'Sesi kapat'} position="top">
                <button
                  onClick={() => setIsDeafened(!isDeafened)}
                  className="btn btn-icon btn-ghost"
                  id="sidebar-deafen-btn"
                  style={{ flex: 1 }}
                >
                  {isDeafened ? <VolumeX size={15} color="var(--color-danger)" /> : <Volume2 size={15} />}
                </button>
              </Tooltip>
              <ThemeToggle />
              <Tooltip content="Çıkış yap" position="top">
                <button
                  onClick={() => signOut({ callbackUrl: '/' })}
                  className="btn btn-icon btn-ghost"
                  id="sidebar-logout-btn"
                >
                  <LogOut size={15} />
                </button>
              </Tooltip>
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
        background: active ? 'var(--bg-active)' : 'var(--bg-surface)',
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
