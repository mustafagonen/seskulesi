'use client';

import { useState, useEffect, use } from 'react';
import {
  collection, onSnapshot, query, orderBy, where, doc, getDoc
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { Tower, Room, InnerGarden } from '@/types';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import { 
  Plus, Hash, Castle, ChevronLeft, Settings, Users, Info, 
  Radio, Lock, ArrowLeft, LogOut, MessageSquare, Leaf, Sparkles, PlusCircle 
} from 'lucide-react';
import { isSuper, hasPermission } from '@/lib/roles';
import { RoomCard } from '@/components/room/RoomCard';
import { CreateRoomModal } from '@/components/room/CreateRoomModal';
import { TowerManageModal } from '@/components/tower/TowerManageModal';
import { CreateGardenModal } from '@/components/tower/CreateGardenModal';
import { FoyerChat } from '@/components/tower/FoyerChat';
import { useTower } from '@/providers/TowerProvider';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

export default function TowerPage({ params }: { params: Promise<{ towerId: string }> }) {
  const { towerId } = use(params);
  const { data: session } = useSession();
  const router = useRouter();
  const { setActiveTowerId, joinTower, joinedTowers, leaveTower } = useTower();
  const [tower, setTower] = useState<Tower | null>(null);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [textChannels, setTextChannels] = useState<InnerGarden[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showManageModal, setShowManageModal] = useState(false);
  const [showGardenModal, setShowGardenModal] = useState(false);

  const [userMember, setUserMember] = useState<any>(null);

  const isMember = joinedTowers.some((t) => t.id === towerId);
  const isOwner = tower?.ownerId === session?.user?.id;
  const isTowerMember = isOwner || isMember;
  const hasAccess = isTowerMember || (tower && tower.isPublic);

  const canCreate = isTowerMember && hasPermission(userMember?.role || 'cadet', 'create_room', session?.user?.email);

  const visibleRooms = isTowerMember ? rooms : rooms.filter((r) => r.isPublic);

  useEffect(() => {
    setActiveTowerId(towerId);
  }, [towerId, setActiveTowerId]);

  useEffect(() => {
    const q = query(collection(db, 'towers'), where('id', '==', towerId));
    const unsub = onSnapshot(q, (snap) => {
      if (!snap.empty) setTower(snap.docs[0].data() as Tower);
    });
    return () => unsub();
  }, [towerId]);

  useEffect(() => {
    const q = query(collection(db, 'rooms'), where('towerId', '==', towerId));
    const unsub = onSnapshot(q, (snap) => {
      const data = snap.docs.map((d) => ({ ...d.data() })) as Room[];
      setRooms(data.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)));
      setLoading(false);
    });
    return () => unsub();
  }, [towerId]);

  useEffect(() => {
    const q = query(collection(db, 'innerGardens'), where('towerId', '==', towerId));
    const unsub = onSnapshot(q, (snap) => {
      const data = snap.docs.map((d) => ({ id: d.id, ...d.data() })) as InnerGarden[];
      setTextChannels(data.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)));
    });
    return () => unsub();
  }, [towerId]);

  useEffect(() => {
    if (session?.user?.id || session?.user?.email) {
      const userId = session.user.id || session.user.email || '';
      const memberId = `${towerId}_${userId}`;
      const unsub = onSnapshot(doc(db, 'towerMembers', memberId), (snap) => {
        if (snap.exists()) {
          setUserMember(snap.data());
        } else {
          setUserMember(null);
        }
      });
      return () => unsub();
    }
  }, [towerId, session]);

  if (loading && !tower) {
    return (
      <div style={{ padding: 40, display: 'flex', justifyContent: 'center' }}>
        <div style={{ width: '100%', maxWidth: 800, height: 400, borderRadius: 24, background: 'rgba(255,255,255,0.05)' }} />
      </div>
    );
  }

  if (!hasAccess && !loading) {
    return (
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 40, minHeight: '60vh' }}>
        <div style={{ maxWidth: 400, width: '100%', textAlign: 'center', padding: 40, background: 'var(--bg-surface)', borderRadius: 24, border: '1px solid var(--border-subtle)' }}>
          <Lock size={40} color="#EF4444" style={{ marginBottom: 20 }} />
          <h2 style={{ fontSize: '1.5rem', fontWeight: 800 }}>Özel Topluluk</h2>
          <p style={{ color: 'var(--text-muted)', marginBottom: 24 }}>Bu kule gizli olarak ayarlanmış. Katılmak için davet almalısın.</p>
          <Link href="/lobby" className="btn btn-ghost" style={{ width: '100%' }}>Lobiye Geri Dön</Link>
        </div>
      </div>
    );
  }

  return (
    <div style={{ height: '100%', overflowY: 'auto', display: 'flex', flexDirection: 'column', background: 'var(--bg-primary)' }}>
      <div className="tower-section" style={{
        paddingTop: '48px',
        paddingBottom: '48px',
        background: `linear-gradient(to bottom, ${tower?.bannerColor || 'var(--accent-primary)'}33, transparent)`,
        borderBottom: '1px solid var(--border-subtle)',
        position: 'relative'
      }}>
        <div className="tower-content" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '32px' }}>
          <div style={{ display: 'flex', gap: '24px', alignItems: 'center' }}>
            <div style={{
              width: '100px',
              height: '100px',
              borderRadius: '28px',
              backgroundColor: tower?.bannerColor || 'var(--accent-primary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '40px',
              fontWeight: 900,
              color: 'white',
              boxShadow: '0 20px 40px rgba(0,0,0,0.3)'
            }}>
              {tower?.shortName || tower?.name.substring(0, 1).toUpperCase()}
            </div>
            <div>
              <h1 style={{ fontSize: '36px', fontWeight: 900, margin: '0 0 8px' }}>{tower?.name}</h1>
              <div style={{ display: 'flex', gap: '16px', alignItems: 'center', fontSize: '13px', color: 'var(--text-muted)' }}>
                <div style={{ background: 'var(--bg-elevated)', padding: '4px 10px', borderRadius: '8px', color: 'var(--accent-primary)', fontWeight: 800 }}>
                  {tower?.uniqueId}
                </div>
                <span>FOUNDER: <strong>{tower?.ownerName}</strong></span>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '12px' }}>
            {isTowerMember ? (
              <>
                <button onClick={() => setShowGardenModal(true)} style={{ height: '48px', padding: '0 20px', borderRadius: '14px', border: '1px solid var(--border-subtle)', background: 'var(--bg-surface)', color: 'var(--text-primary)', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Leaf size={18} color="#10B981" /> İç Bahçe Kur
                </button>
                <button onClick={() => setShowCreateModal(true)} style={{ height: '48px', padding: '0 24px', borderRadius: '14px', border: 'none', background: 'var(--accent-primary)', color: 'black', fontWeight: 800, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px', boxShadow: '0 8px 20px rgba(245,158,11,0.2)' }}>
                  <Plus size={20} /> Oda Aç
                </button>
                <button onClick={() => setShowManageModal(true)} style={{ width: '48px', height: '48px', borderRadius: '14px', border: '1px solid var(--border-subtle)', background: 'var(--bg-surface)', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                  <Settings size={20} />
                </button>
              </>
            ) : (
              <button onClick={() => joinTower(tower?.id || '')} style={{ height: '56px', padding: '0 32px', borderRadius: '16px', border: 'none', background: 'var(--accent-primary)', color: 'black', fontWeight: 900, fontSize: '16px', cursor: 'pointer' }}>
                KULEYE KATIL
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Grid Area */}
      <div className="tower-section" style={{ flex: 1, paddingTop: '48px', paddingBottom: '48px' }}>
        <div className="tower-content">
          <div className="tower-main-grid">
          
          {/* Channels Column */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '40px' }}>
            {/* Metin Kanalları */}
            <section>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '24px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <Leaf size={20} color="#10B981" />
                  <h3 style={{ fontSize: '12px', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--text-muted)' }}>İç Bahçeler</h3>
                </div>
                {canCreate && (
                  <button 
                    onClick={() => setShowGardenModal(true)}
                    style={{ 
                      background: 'none', 
                      border: 'none', 
                      color: 'var(--text-muted)', 
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: 4,
                      borderRadius: '50%',
                      transition: 'all 0.2s'
                    }}
                    onMouseEnter={(e) => e.currentTarget.style.color = 'var(--accent-primary)'}
                    onMouseLeave={(e) => e.currentTarget.style.color = 'var(--text-muted)'}
                  >
                    <Plus size={22} />
                  </button>
                )}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {textChannels.map(garden => (
                  <Link key={garden.id} href={`/tower/${towerId}/garden/${garden.id}`} style={{ textDecoration: 'none' }}>
                    <div style={{ padding: '14px 20px', borderRadius: '16px', background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '12px', transition: 'all 0.2s' }}>
                      <MessageSquare size={16} opacity={0.5} />
                      <span style={{ fontSize: '14px', fontWeight: 700 }}>{garden.name}</span>
                    </div>
                  </Link>
                ))}
                {textChannels.length === 0 && (
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', paddingLeft: '8px' }}>Henüz iç bahçe kurulmadı.</p>
                )}
              </div>
            </section>

            {/* Sesli Odalar */}
            <section>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '24px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <Radio size={20} color="var(--accent-primary)" />
                  <h3 style={{ fontSize: '12px', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--text-muted)' }}>Sesli Kanallar</h3>
                </div>
                {canCreate && (
                  <button 
                    onClick={() => setShowCreateModal(true)}
                    style={{ 
                      background: 'none', 
                      border: 'none', 
                      color: 'var(--text-muted)', 
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: 4,
                      borderRadius: '50%',
                      transition: 'all 0.2s'
                    }}
                    onMouseEnter={(e) => e.currentTarget.style.color = 'var(--accent-primary)'}
                    onMouseLeave={(e) => e.currentTarget.style.color = 'var(--text-muted)'}
                  >
                    <Plus size={22} />
                  </button>
                )}
              </div>
              <div style={{ display: 'grid', gap: '12px' }}>
                {visibleRooms.map((room, i) => (
                  <RoomCard key={room.id} room={room} index={i} isTowerMember={isTowerMember} />
                ))}
                {visibleRooms.length === 0 && (
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', paddingLeft: '8px' }}>Henüz oda açılmadı.</p>
                )}
              </div>
            </section>
          </div>

          {/* Foyer / Interaction Column */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '40px' }}>
             <section>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '24px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <Sparkles size={18} color="var(--accent-primary)" />
                  <h3 style={{ fontSize: '12px', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--text-muted)' }}>Kule Fuayesi</h3>
                </div>
                <button 
                  onClick={() => {
                    navigator.clipboard.writeText(window.location.href);
                    toast.success('Davet linki kopyalandı! 🚀');
                  }}
                  style={{ background: 'rgba(245,158,11,0.1)', color: 'var(--accent-primary)', border: '1px solid rgba(245,158,11,0.2)', padding: '6px 12px', borderRadius: '10px', fontSize: '11px', fontWeight: 800, cursor: 'pointer' }}
                >
                  DAVET LİNKİ
                </button>
              </div>

              <FoyerChat towerId={towerId} userRole={userMember?.role} />
             </section>

             <div style={{ padding: '32px', borderRadius: '32px', background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', boxShadow: '0 20px 40px rgba(0,0,0,0.2)' }}>
                <h4 style={{ fontSize: '11px', fontWeight: 900, color: 'var(--accent-primary)', textTransform: 'uppercase', letterSpacing: '0.2em', marginBottom: '16px' }}>Kule Manifestosu</h4>
                <p style={{ fontSize: '15px', color: 'var(--text-secondary)', lineHeight: '1.7', fontWeight: 500, fontStyle: 'italic' }}>
                  "{tower?.description || 'Bu kulede henüz bir manifesto yayınlanmadı. Liderinizden kule tanımını güncellemesini isteyin.'}"
                </p>
             </div>
          </div>

          </div>
        </div>
      </div>

      {showGardenModal && session?.user && tower && (
        <CreateGardenModal 
          onClose={() => setShowGardenModal(false)} 
          userId={session.user.id || session.user.email || ''} 
          userName={session.user.name || ''} 
          towerId={tower.id} 
        />
      )}
      {showCreateModal && session?.user && tower && (
        <CreateRoomModal 
          onClose={() => setShowCreateModal(false)} 
          userId={session.user.id || session.user.email || ''} 
          userName={session.user.name || ''} 
          towerId={tower.id} 
          isTowerPublic={tower.isPublic} 
        />
      )}
      {showManageModal && tower && session?.user && (
        <TowerManageModal 
          tower={tower} 
          userId={session.user.id || session.user.email || ''} 
          isOwner={isOwner} 
          onClose={() => setShowManageModal(false)} 
          onLeave={() => { leaveTower(tower.id); router.push('/lobby'); }} 
          onDelete={() => { setActiveTowerId(null); router.push('/lobby'); }} 
        />
      )}
    </div>
  );
}
