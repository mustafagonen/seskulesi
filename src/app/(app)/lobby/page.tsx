'use client';

import { useState, useEffect } from 'react';
import {
  collection, onSnapshot, query, orderBy, where, addDoc, serverTimestamp
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { Tower } from '@/types';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import { Plus, Users, Hash, Lock, Zap, Search, Castle, ChevronRight, Mic } from 'lucide-react';
import { generateRoomId } from '@/lib/utils';
import { EmptyRoomsState } from '@/components/lobby/EmptyRoomsState';
import { CreateTowerModal } from '@/components/lobby/CreateTowerModal';
import { TowerContextMenu } from '@/components/tower/TowerContextMenu';
import { TowerManageModal } from '@/components/tower/TowerManageModal';
import { AnimatePresence } from 'framer-motion';
import { useTower } from '@/providers/TowerProvider';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { isSuper } from '@/lib/roles';

export default function LobbyPage() {
  const { data: session } = useSession();
  const [towers, setTowers] = useState<Tower[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; tower: Tower } | null>(null);
  const [manageTower, setManageTower] = useState<Tower | null>(null);
  const [manageTowerDefaultTab, setManageTowerDefaultTab] = useState<'members' | 'manage_members' | 'danger'>('members');
  const { setActiveTowerId, leaveTower, joinedTowers } = useTower();
  const router = useRouter();

  const isSuperAdmin = isSuper(session?.user?.email);

  useEffect(() => {
    setActiveTowerId(null);
  }, [setActiveTowerId]);

  // Gerçek zamanlı kule listesi
  useEffect(() => {
    const q = query(
      collection(db, 'towers'),
      where('isPublic', '==', true)
    );

    const unsub = onSnapshot(q, {
      next: (snap) => {
        const data = snap.docs.map((d) => ({ id: d.id, ...d.data() })) as Tower[];
        // Sort in memory by createdAt desc
        const sorted = data.sort((a, b) => 
          (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)
        );
        setTowers(sorted);
        setLoading(false);
      },
      error: (err) => {
        console.warn('Kule listesi yüklenemedi (Yetki sorunu):', err.message);
        setLoading(false);
      }
    });

    // 3 saniye içinde sonuç gelmezse (veya bitmezse) loading'i kapat
    const timeout = setTimeout(() => {
      setLoading(false);
    }, 3000);

    return () => {
      unsub();
      clearTimeout(timeout);
    };
  }, []);

  const filteredTowers = towers.filter((t) =>
    t.name.toLowerCase().includes(search.toLowerCase()) ||
    t.tags?.some((tag) => tag.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div style={{ height: '100%', overflowY: 'auto', display: 'flex', flexDirection: 'column', background: 'var(--bg-primary)' }}>
      {/* Header */}
      <div
        className="glass"
        style={{
          padding: '24px 32px',
          borderBottom: '1px solid var(--border-subtle)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
          flexWrap: 'wrap',
          background: 'rgba(12, 10, 9, 0.8)',
          backdropFilter: 'blur(12px)',
          position: 'sticky',
          top: 0,
          zIndex: 10
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ width: 44, height: 44, borderRadius: 14, background: 'var(--accent-primary-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Castle size={22} color="var(--accent-primary)" />
          </div>
          <div>
            <h1 style={{ fontFamily: 'Outfit, sans-serif', fontSize: '1.25rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
              Kuleler & Topluluklar
            </h1>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '2px 0 0' }}>
              {towers.length} topluluk kulesi — keşfetmeye başla
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <div style={{ position: 'relative', width: 220 }}>
            <Search
              size={14}
              style={{
                position: 'absolute',
                left: 12,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
              }}
            />
            <input
              type="text"
              placeholder="Kule ara..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input input-sm"
              style={{ paddingLeft: 34, width: '100%', borderRadius: 10 }}
            />
          </div>

          {session ? (
            <button
              onClick={() => {
                const isGuest = session?.user?.id?.startsWith('guest_') || (session?.user as any)?.isGuest;
                if (isGuest) {
                  toast.error('Kule inşa etmek için lütfen Google hesabınızla giriş yapın.');
                  return;
                }
                setShowCreateModal(true);
              }}
              className="btn btn-primary btn-sm"
            >
              <Castle size={15} />
              Kule İnşa Et
            </button>
          ) : (
            <Link href="/login" className="btn btn-primary btn-sm">
              Giriş Yap
            </Link>
          )}
        </div>
      </div>

      {/* Üye olunan kuleler — aktif kuleyi buradan değiştir (özel kuleler dahil) */}
      {session && joinedTowers.length > 0 && (
        <section className="my-towers">
          <div className="my-towers-title">
            <Castle size={13} color="var(--accent-primary)" /> Kulelerim
          </div>
          <div className="my-towers-list no-scrollbar">
            {joinedTowers.map((tower) => {
              const color = tower.bannerColor || 'var(--accent-primary)';
              return (
                <div
                  key={tower.id}
                  role="link"
                  tabIndex={0}
                  className="my-tower-chip"
                  style={{ ['--tower-color' as string]: color }}
                  onClick={() => { setActiveTowerId(tower.id); router.push(`/tower/${tower.id}/rooms`); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') { setActiveTowerId(tower.id); router.push(`/tower/${tower.id}/rooms`); } }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setContextMenu({ x: e.clientX, y: e.clientY, tower });
                  }}
                  title={tower.name}
                >
                  <span className="my-tower-chip-avatar">
                    {(tower.shortName || tower.name).substring(0, 3).toUpperCase()}
                  </span>
                  <span className="my-tower-chip-text">
                    <span className="my-tower-chip-name">{tower.name}</span>
                    <span className="my-tower-chip-meta">
                      {!tower.isPublic && <Lock size={9} />}
                      <Users size={10} /> {tower.memberCount || 0}
                    </span>
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Oda listesi */}
      <div style={{ padding: 24, flex: 1 }}>
        {loading ? (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
              gap: 16,
            }}
          >
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="skeleton" style={{ height: 130 }} />
            ))}
          </div>
        ) : filteredTowers.length === 0 ? (
          <EmptyRoomsState
            searchQuery={search}
            onShowCreateModal={() => setShowCreateModal(true)}
            hasSession={!!session}
          />
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
              gap: 20,
            }}
          >
            {filteredTowers.map((tower, i) => (
              <TowerCard 
                key={tower.id} 
                tower={tower} 
                index={i} 
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setContextMenu({ x: e.clientX, y: e.clientY, tower });
                }}
              />
            ))}
          </div>
        )}
      </div>

      {/* Create Tower Modal */}
      {showCreateModal && session && (
        <CreateTowerModal
          onClose={() => setShowCreateModal(false)}
          userId={session.user?.id || session.user?.email || ''}
          userName={session.user?.name || 'Kullanıcı'}
        />
      )}

      {/* Sağ Tık Kule Context Menüsü */}
      <AnimatePresence>
        {contextMenu && (
          <TowerContextMenu
            tower={contextMenu.tower}
            x={contextMenu.x}
            y={contextMenu.y}
            currentUserMember={null}
            currentUserEmail={session?.user?.email}
            isOwner={contextMenu.tower.ownerId === session?.user?.id}
            isSuperAdmin={isSuperAdmin}
            onManage={() => { setManageTowerDefaultTab('members'); setManageTower(contextMenu.tower); }}
            onLeave={() => leaveTower(contextMenu.tower.id)}
            onDelete={() => { setManageTowerDefaultTab('danger'); setManageTower(contextMenu.tower); }}
            onClose={() => setContextMenu(null)}
          />
        )}
      </AnimatePresence>

      {/* Kule Yönetim Modalı */}
      {manageTower && (
        <TowerManageModal
          tower={manageTower}
          userId={session?.user?.id || ''}
          isOwner={manageTower.ownerId === session?.user?.id || isSuperAdmin}
          defaultTab={manageTowerDefaultTab}
          onClose={() => { setManageTower(null); setManageTowerDefaultTab('members'); }}
          onLeave={() => {
            leaveTower(manageTower.id);
            setManageTower(null);
          }}
          onDelete={() => {
            leaveTower(manageTower.id);
            setManageTower(null);
            router.push('/lobby');
          }}
        />
      )}
    </div>
  );
}

// ===== TOWER CARD =====
function TowerCard({ tower, index, onContextMenu }: { tower: Tower; index: number; onContextMenu?: (e: React.MouseEvent) => void }) {
  const { joinTower } = useTower();
  const router = useRouter();
  const [voiceCount, setVoiceCount] = useState(0);

  // Real-time voice participant count
  // Client-side filtre: lastSeen'i 5 dakikadan eski olanları stale kabul edip sayma
  useEffect(() => {
    const q = query(collection(db, 'roomPresences'), where('towerId', '==', tower.id));
    return onSnapshot(q, (snap) => {
      const cutoff = Date.now() - 5 * 60 * 1000;
      const active = snap.docs.filter((d) => {
        const lastSeen = d.data().lastSeen;
        if (!lastSeen) return false;
        const ms = lastSeen.toMillis ? lastSeen.toMillis() : Number(lastSeen);
        return ms >= cutoff;
      });
      setVoiceCount(active.length);
    });
  }, [tower.id]);

  useEffect(() => {
    // Kendi kendini iyileştirme: Oda ve Üye sayılarını düzelt.
    let cancelled = false;
    const healCount = async () => {
      if (cancelled) return;
      try {
        const { collection, query, where, getDocs, updateDoc } = await import('firebase/firestore');

        // Oda ve üye sayılarını paralel oku
        const [snapRooms, snapMembers] = await Promise.all([
          getDocs(query(collection(db, 'rooms'), where('towerId', '==', tower.id))),
          getDocs(query(collection(db, 'towerMembers'), where('towerId', '==', tower.id))),
        ]);
        if (cancelled) return;
        const actualRoomCount = snapRooms.size;
        const actualMemberCount = snapMembers.size;
        
        const needsRoomHeal = tower.roomCount !== actualRoomCount;
        const needsMemberHeal = (tower.memberCount || 0) !== actualMemberCount;

        if (needsRoomHeal || needsMemberHeal) {
          // Kuleyi 'id' alanına göre bul (Doküman ID'si farklı olabilir)
          const qTower = query(collection(db, 'towers'), where('id', '==', tower.id));
          const towerSnap = await getDocs(qTower);
          
          if (!towerSnap.empty) {
            console.log(`Heal stats for ${tower.name}: Rooms ${tower.roomCount}->${actualRoomCount}, Members ${tower.memberCount}->${actualMemberCount}`);
            await updateDoc(towerSnap.docs[0].ref, { 
              roomCount: actualRoomCount,
              memberCount: actualMemberCount
            });
          }
        }
      } catch (err) {
        console.warn('İstatistik iyileştirme hatası:', err);
      }
    };

    // İlk boyama ve canlı dinleyicilerle yarışmasın: kısa bir gecikmeyle başla
    const timer = setTimeout(healCount, 1500);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [tower.id, tower.roomCount, tower.memberCount, tower.name]);

  const handleJoin = async (e: React.MouseEvent) => {
    e.preventDefault();
    await joinTower(tower.id);
    // Kuleye girişte fuaye yerine doğrudan sesli odalara in
    router.push(`/tower/${tower.id}/rooms`);
  };

  return (
    <div
      onClick={handleJoin}
      onContextMenu={onContextMenu}
      className="card animate-fade-in-up"
      style={{
        textDecoration: 'none',
        display: 'block',
        animationDelay: `${index * 0.05}s`,
        cursor: 'pointer',
        padding: 0,
        overflow: 'hidden',
        background: 'var(--bg-surface)',
        border: '1px solid var(--border-subtle)',
        borderRadius: 20,
        transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
        boxShadow: 'var(--shadow-lg)',
      }}
      id={`tower-card-${tower.id}`}
    >
      {/* Banner */}
      <div style={{
        height: 60,
        background: `linear-gradient(to right, ${tower.bannerColor || 'var(--accent-primary)'}, rgba(0,0,0,0.4))`,
        position: 'relative'
      }} />

      <div style={{ padding: '0 20px 20px', marginTop: -30 }}>
        {/* Logo/Icon Area */}
        <div style={{
          width: 72,
          height: 72,
          borderRadius: 20,
          background: 'var(--bg-elevated)',
          border: '4px solid var(--bg-surface)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: 12,
          boxShadow: '0 8px 16px rgba(0,0,0,0.5)',
          position: 'relative',
          zIndex: 2,
        }}>
          <Castle size={32} color={tower.bannerColor || 'var(--accent-primary)'} />
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h3 style={{
              fontFamily: 'Outfit, sans-serif',
              fontSize: '1.2rem',
              fontWeight: 800,
              marginBottom: 4,
              color: 'var(--text-primary)'
            }}>
              {tower.name}
            </h3>
            <p style={{
              fontSize: 13,
              color: 'var(--text-muted)',
              lineHeight: 1.5,
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
              marginBottom: 16
            }}>
              {tower.description || 'Bu topluluk kulesinde henüz bir açıklama yok.'}
            </p>
          </div>
        </div>

        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingTop: 16,
          borderTop: '1px solid var(--border-subtle)',
          fontSize: 11,
          color: 'var(--text-secondary)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <Hash size={13} color="var(--accent-primary)" /> {tower.roomCount || 0} Oda
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <Users size={13} color="var(--accent-primary)" /> {tower.memberCount || 0} Üye
            </span>
            {voiceCount > 0 && (
              <span style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'var(--accent-primary)', fontWeight: 800 }}>
                <Mic size={13} className="animate-pulse" /> {voiceCount} Seste
              </span>
            )}
            <span style={{ color: 'var(--text-muted)' }}>•</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 3, fontWeight: 700, color: 'var(--text-muted)', fontSize: 10 }}>
              {tower.uniqueId}
            </span>
          </div>
          <ChevronRight size={16} />
        </div>
      </div>
    </div>
  );
}

