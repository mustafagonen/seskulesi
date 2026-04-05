'use client';

import { useState, useEffect, use } from 'react';
import {
  collection, onSnapshot, query, orderBy, where, doc, getDoc
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { Tower, Room } from '@/types';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import { Plus, Hash, Castle, ChevronLeft, Settings, Users, Info, Radio, Lock, ArrowLeft, LogOut } from 'lucide-react';
import { RoomCard } from '@/components/room/RoomCard';
import { CreateRoomModal } from '@/components/room/CreateRoomModal';
import { TowerManageModal } from '@/components/tower/TowerManageModal';
import { useTower } from '@/providers/TowerProvider';
import { useRouter } from 'next/navigation';

export default function TowerPage({ params }: { params: Promise<{ towerId: string }> }) {
  const { towerId } = use(params);
  const { data: session } = useSession();
  const router = useRouter();
  const { setActiveTowerId, joinTower, joinedTowers, leaveTower } = useTower();
  const [tower, setTower] = useState<Tower | null>(null);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showManageModal, setShowManageModal] = useState(false);

  const isMember = joinedTowers.some((t) => t.id === towerId);
  const isOwner = tower?.ownerId === session?.user?.id;
  const isTowerMember = isOwner || isMember;
  const hasAccess = isTowerMember || (tower && tower.isPublic);

  // Odaları gizlilik kuralına göre filtrele:
  // - Kule üyesiyse: tüm odaları gör
  // - Kule üyesi değilse: sadece public odaları gör
  const visibleRooms = isTowerMember
    ? rooms
    : rooms.filter((r) => r.isPublic);

  // Sayfa yüklendiğinde bu kuleyi aktif seç
  useEffect(() => {
    setActiveTowerId(towerId);
  }, [towerId, setActiveTowerId]);

  // Kule bilgilerini getir
  useEffect(() => {
    const fetchTower = async () => {
      try {
        // Query by 'id' field instead of doc id since we stored it that way
        const q = query(collection(db, 'towers'), where('id', '==', towerId));
        const snap = await onSnapshot(q, (querySnap) => {
          if (!querySnap.empty) {
            setTower(querySnap.docs[0].data() as Tower);
          }
        });
        return () => snap();
      } catch (e) {
        console.error('Kule yükleme hatası:', e);
      }
    };
    fetchTower();
  }, [towerId]);

  // Odaları getir
  useEffect(() => {
    const q = query(
      collection(db, 'rooms'),
      where('towerId', '==', towerId)
    );

    const unsub = onSnapshot(q, (snap) => {
      const data = snap.docs.map((d) => ({ ...d.data() })) as Room[];
      // En yeni odayı en üstte göster (Bellekte sıralama)
      const sorted = data.sort((a, b) => 
        (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)
      );
      setRooms(sorted);
      setLoading(false);
    });

    return () => unsub();
  }, [towerId]);

  if (loading && !tower) {
    return (
      <div style={{ padding: 40, display: 'flex', justifyContent: 'center' }}>
        <div className="skeleton" style={{ width: '100%', maxWidth: 800, height: 400, borderRadius: 24 }} />
      </div>
    );
  }

  if (!tower && !loading) {
    return (
      <div style={{ padding: 40, textAlign: 'center' }}>
        <Castle size={64} color="var(--text-muted)" style={{ marginBottom: 20, opacity: 0.5 }} />
        <h2 style={{ fontSize: '1.5rem', fontWeight: 800, marginBottom: 12 }}>Kule Bulunamadı</h2>
        <p style={{ color: 'var(--text-muted)', marginBottom: 24 }}>Aradığın kule yıkılmış veya hiç inşa edilmemiş olabilir.</p>
        <Link href="/lobby" className="btn btn-primary">Lobiye Dön</Link>
      </div>
    );
  }

  if (!hasAccess && !loading) {
    return (
      <div style={{ 
        flex: 1, 
        display: 'flex', 
        alignItems: 'center', 
        justifyContent: 'center', 
        padding: 40,
        minHeight: '60vh',
        background: 'radial-gradient(circle at center, rgba(245,158,11,0.05) 0%, transparent 70%)' 
      }}>
        <div className="card animate-fade-in-up" style={{ maxWidth: 400, width: '100%', textAlign: 'center', padding: 40 }}>
          <div style={{
            width: 80,
            height: 80,
            borderRadius: '50%',
            background: 'rgba(239,68,68,0.1)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 24px',
            border: '2px solid rgba(239,68,68,0.2)'
          }}>
            <Lock size={40} color="#EF4444" />
          </div>
          <h2 style={{ fontFamily: 'Outfit, sans-serif', fontSize: '1.5rem', fontWeight: 800, marginBottom: 12 }}>
            Özel Topluluk
          </h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: 14, lineHeight: 1.6, marginBottom: 24 }}>
            Bu kule gizli olarak ayarlanmış. İçeriği görmek ve odalara katılmak için sahibi tarafından davet edilmeniz gerekir.
          </p>
          
          <div style={{ 
            background: 'var(--bg-elevated)', 
            padding: '12px 16px', 
            borderRadius: 12, 
            marginBottom: 24,
            border: '1px solid var(--border-subtle)',
            fontSize: 13
          }}>
            <span style={{ color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>Kule Kimliği (UID)</span>
            <code style={{ color: 'var(--accent-primary)', fontWeight: 700 }}>{tower?.uniqueId || 'Yükleniyor...'}</code>
          </div>

          <Link href="/lobby" className="btn btn-ghost" style={{ width: '100%' }}>
            <ArrowLeft size={16} /> Keşfete Geri Dön
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div style={{ height: '100%', overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
      {/* Tower Header */}
      <div style={{
        padding: '32px 24px',
        background: `linear-gradient(to bottom, ${tower?.bannerColor || 'var(--accent-primary)'}44, var(--bg-primary))`,
        borderBottom: '1px solid var(--border-subtle)',
      }}>
        <div style={{ maxWidth: 1000, margin: '0 auto', width: '100%' }}>
          <Link href="/lobby" style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 13,
            color: 'var(--text-muted)',
            textDecoration: 'none',
            marginBottom: 20,
            transition: 'color 0.2s'
          }} onMouseEnter={e => e.currentTarget.style.color = 'var(--text-primary)'} 
             onMouseLeave={e => e.currentTarget.style.color = 'var(--text-muted)'}>
            <ChevronLeft size={16} /> Lobiye Dön
          </Link>

          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 24, flexWrap: 'wrap' }}>
            {/* Logo: Premium Glassmorphic Squircle with Bloom */}
            <div style={{ position: 'relative' }}>
              {/* Bloom Shadow (The soft glow) */}
              <div style={{
                position: 'absolute',
                inset: -10,
                background: tower?.bannerColor || 'var(--accent-primary)',
                filter: 'blur(30px)',
                opacity: 0.25,
                borderRadius: 32,
                zIndex: 0
              }} />
              
              <div style={{
                width: 110,
                height: 110,
                borderRadius: 32,
                background: `linear-gradient(135deg, rgba(255,255,255,0.1), rgba(255,255,255,0.02))`,
                backdropFilter: 'blur(12px)',
                WebkitBackdropFilter: 'blur(12px)',
                border: `1.5px solid rgba(255,255,255,0.15)`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                color: '#fff',
                fontSize: 36,
                fontWeight: 900,
                fontFamily: 'Outfit, sans-serif',
                boxShadow: '0 20px 40px rgba(0,0,0,0.4), inset 0 0 0 1px rgba(255,255,255,0.1)',
                position: 'relative',
                zIndex: 1,
                overflow: 'hidden'
              }} className="animate-pulse-subtle">
                {/* Subtle overlay gradient */}
                <div style={{
                  position: 'absolute',
                  inset: 0,
                  background: `radial-gradient(circle at top left, ${tower?.bannerColor || 'var(--accent-primary)'}22, transparent 70%)`
                }} />
                
                <span style={{ 
                  position: 'relative', 
                  zIndex: 2,
                  textShadow: '0 4px 12px rgba(0,0,0,0.3)',
                  letterSpacing: '-0.02em'
                }}>
                  {tower?.shortName || tower?.name.substring(0, 1).toUpperCase()}
                </span>
              </div>
            </div>

            <div style={{ flex: 1, minWidth: 300 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 4 }}>
                <h1 style={{ fontFamily: 'Outfit, sans-serif', fontSize: '2.25rem', fontWeight: 900 }}>{tower?.name}</h1>
                {!tower?.isPublic && (
                  <div style={{ 
                    padding: '4px 10px', 
                    background: 'rgba(0,0,0,0.3)', 
                    borderRadius: 8, 
                    display: 'flex', 
                    alignItems: 'center', 
                    gap: 6,
                    fontSize: 11,
                    fontWeight: 700,
                    color: 'var(--text-secondary)',
                    backdropFilter: 'blur(4px)',
                    border: '1px solid rgba(255,255,255,0.1)'
                  }}>
                    <Lock size={12} /> ÖZEL
                  </div>
                )}
                {session?.user?.id === tower?.ownerId && (
                  <span style={{
                    padding: '3px 10px', borderRadius: 8, fontSize: 11, fontWeight: 700,
                    background: 'rgba(245,158,11,0.15)', color: 'var(--accent-primary)',
                    border: '1px solid rgba(245,158,11,0.2)'
                  }}>Komutan</span>
                )}
                {isTowerMember && (
                  <button
                    onClick={() => setShowManageModal(true)}
                    className="btn btn-icon btn-ghost"
                    style={{ borderRadius: '50%' }}
                    title="Üye listesi ve yönetim"
                  >
                    <Settings size={18} />
                  </button>
                )}
              </div>
              
              <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text-primary)', fontSize: 13, background: 'rgba(255,255,255,0.05)', padding: '4px 10px', borderRadius: 8 }}>
                  <Castle size={14} color="var(--accent-primary)" />
                  <span style={{ fontWeight: 700 }}>{tower?.uniqueId}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text-muted)', fontSize: 13 }}>
                  <Users size={16} />
                  <span>{tower?.ownerName}</span>
                </div>
              </div>

              <p style={{ fontSize: 15, color: 'var(--text-secondary)', maxWidth: 600, lineHeight: 1.6 }}>
                {tower?.description || 'Bu kulede sesler yükseliyor. Topluluğa katıl ve sohbete başla.'}
              </p>
            </div>

            <div style={{ display: 'flex', gap: 12 }}>
              {!session ? (
                <Link href="/" className="btn btn-primary" style={{ height: 48, padding: '0 24px', borderRadius: 12, fontWeight: 700, textDecoration: 'none' }}>
                  Katılmak İçin Giriş Yap
                </Link>
              ) : isTowerMember ? (
                <button
                  onClick={() => setShowCreateModal(true)}
                  className="btn btn-primary"
                  style={{ height: 48, padding: '0 24px', borderRadius: 12, fontWeight: 700 }}
                >
                  <Plus size={18} /> Oda Oluştur
                </button>
              ) : (
                <button
                  onClick={() => joinTower(tower?.id || '')}
                  className="btn btn-primary"
                  style={{ height: 48, padding: '0 24px', borderRadius: 12, fontWeight: 700 }}
                >
                  <Users size={18} /> Bu Kuleye Katıl
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Main Content: Room List */}
      <div style={{ flex: 1, padding: '40px 24px' }}>
        <div style={{ maxWidth: 1000, margin: '0 auto', width: '100%' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 24 }}>
            <Hash size={20} color="var(--accent-primary)" />
            <h2 style={{ fontSize: '1.25rem', fontWeight: 800 }}>Sesli Odalar</h2>
            <span style={{ fontSize: 12, color: 'var(--text-muted)', background: 'var(--bg-elevated)', padding: '2px 8px', borderRadius: 12 }}>
              {visibleRooms.length} {isTowerMember ? 'Aktif' : 'Açık'}
            </span>
          </div>

          {visibleRooms.length === 0 ? (
            <div style={{
              padding: '60px 40px',
              textAlign: 'center',
              background: 'var(--bg-surface)',
              borderRadius: 24,
              border: '1px dashed var(--border-subtle)',
            }}>
              <Radio size={48} color="var(--text-muted)" style={{ marginBottom: 16, opacity: 0.3 }} />
              <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: 8 }}>Henüz Görünür Oda Yok</h3>
              <p style={{ color: 'var(--text-muted)', fontSize: 14 }}>
                {isTowerMember
                  ? 'Bu kulede henüz sessizlik hakim. İlk odayı sen oluştur!'
                  : 'Bu kulede şu an herkese açık oda yok. Katılmak için üye ol.'}
              </p>
            </div>
          ) : (
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
              gap: 16
            }}>
              {visibleRooms.map((room, i) => (
                <RoomCard key={room.id} room={room} index={i} isTowerMember={isTowerMember} />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Stats/Info Sidebar (Optional placeholder) */}
      <div style={{ padding: '24px', borderTop: '1px solid var(--border-subtle)', background: 'var(--bg-surface)' }}>
        <div style={{ maxWidth: 1000, margin: '0 auto', width: '100%', display: 'flex', gap: 24, color: 'var(--text-muted)', fontSize: 13 }}>
           <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
             <Users size={14} /> Şifreli Bağlantı
           </div>
           <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
             <Info size={14} /> Gecikmesiz Yayın
           </div>
        </div>
      </div>

      {showCreateModal && session && tower && (
        <CreateRoomModal
          onClose={() => setShowCreateModal(false)}
          userId={session.user?.id || session.user?.email || ''}
          userName={session.user?.name || 'Kullanıcı'}
          towerId={tower.id}
          isTowerPublic={tower.isPublic}
        />
      )}

      {showManageModal && tower && session && (
        <TowerManageModal
          tower={tower}
          userId={session.user?.id || session.user?.email || ''}
          isOwner={isOwner}
          onClose={() => setShowManageModal(false)}
          onLeave={() => {
            leaveTower(tower.id);
            router.push('/lobby');
          }}
          onDelete={() => {
            setActiveTowerId(null);
            router.push('/lobby');
          }}
        />
      )}
    </div>
  );
}
