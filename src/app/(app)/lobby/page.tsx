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
import { useTower } from '@/providers/TowerProvider';
import { useRouter } from 'next/navigation';

export default function LobbyPage() {
  const { data: session } = useSession();
  const [towers, setTowers] = useState<Tower[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Gerçek zamanlı kule listesi
  useEffect(() => {
    const q = query(
      collection(db, 'towers'),
      where('isPublic', '==', true)
    );

    const unsub = onSnapshot(q, {
      next: (snap) => {
        const data = snap.docs.map((d) => ({ ...d.data() })) as Tower[];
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
    <div style={{ height: '100%', overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
      {/* Header */}
      <div
        style={{
          padding: '20px 24px',
          borderBottom: '1px solid var(--border-subtle)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
          flexWrap: 'wrap',
          background: 'var(--bg-surface)',
        }}
      >
        <div>
          <h1
            style={{
              fontFamily: 'Outfit, sans-serif',
              fontSize: '1.35rem',
              fontWeight: 800,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              color: 'var(--text-primary)',
              marginBottom: 2,
            }}
          >
            <Castle size={22} color="var(--accent-primary)" />
            Aktif Kuleler
          </h1>
          <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            {towers.length} topluluk kulesi — keşfetmeye başla
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <div style={{ position: 'relative' }}>
            <Search
              size={14}
              style={{
                position: 'absolute',
                left: 10,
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
              className="input"
              style={{ paddingLeft: 32, width: 220, fontSize: 13 }}
              id="lobby-search-input"
            />
          </div>

          {session ? (
            <button
              onClick={() => setShowCreateModal(true)}
              className="btn btn-primary btn-sm"
              id="lobby-create-tower-btn"
            >
              <Castle size={15} />
              Kule İnşa Et
            </button>
          ) : (
            <Link href="/quick" className="btn btn-primary btn-sm" id="lobby-quick-room-btn">
              <Zap size={14} />
              Hızlı Oda Dene
            </Link>
          )}
        </div>
      </div>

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
              <TowerCard key={tower.id} tower={tower} index={i} />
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
    </div>
  );
}

// ===== TOWER CARD =====
function TowerCard({ tower, index }: { tower: Tower; index: number }) {
  const { joinTower } = useTower();
  const router = useRouter();
  const [voiceCount, setVoiceCount] = useState(0);

  // Real-time voice participant count
  useEffect(() => {
    const q = query(collection(db, 'roomPresences'), where('towerId', '==', tower.id));
    return onSnapshot(q, (snap) => {
      setVoiceCount(snap.size);
    });
  }, [tower.id]);

  useEffect(() => {
    // Kendi kendini iyileştirme: Oda ve Üye sayılarını düzelt.
    const healCount = async () => {
      try {
        const { collection, query, where, getDocs, doc, updateDoc } = await import('firebase/firestore');
        
        // Oda sayısını kontrol et
        const qRooms = query(collection(db, 'rooms'), where('towerId', '==', tower.id));
        const snapRooms = await getDocs(qRooms);
        const actualRoomCount = snapRooms.size;

        // Üye sayısını kontrol et
        const qMembers = query(collection(db, 'towerMembers'), where('towerId', '==', tower.id));
        const snapMembers = await getDocs(qMembers);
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
    
    healCount();
  }, [tower.id, tower.roomCount, tower.memberCount, tower.name]);

  const handleJoin = async (e: React.MouseEvent) => {
    e.preventDefault();
    await joinTower(tower.id);
    router.push(`/tower/${tower.id}`);
  };

  return (
    <div
      onClick={handleJoin}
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

