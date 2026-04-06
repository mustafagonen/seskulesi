'use client';

import { useState, useEffect, use, useRef } from 'react';
import {
  collection, onSnapshot, query, orderBy, where, doc, getDoc
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { Tower, Room, InnerGarden } from '@/types';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import { 
  Plus, Hash, Castle, ChevronLeft, Settings, Users, Info, 
  Radio, Lock, ArrowLeft, LogOut, MessageSquare, Leaf, Sparkles, PlusCircle, Trash2, AlertTriangle
} from 'lucide-react';
import { isSuper, hasPermission } from '@/lib/roles';
import { RoomCard } from '@/components/room/RoomCard';
import { CreateRoomModal } from '@/components/room/CreateRoomModal';
import { TowerManageModal } from '@/components/tower/TowerManageModal';
import { CreateGardenModal } from '@/components/tower/CreateGardenModal';
import { FoyerChat } from '@/components/tower/FoyerChat';
import { TowerMembersList } from '@/components/tower/TowerMembersList';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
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
  
  const [editRoom, setEditRoom] = useState<Room | null>(null);
  const [editGarden, setEditGarden] = useState<InnerGarden | null>(null);

  const [roomToDelete, setRoomToDelete] = useState<string | null>(null);
  const [gardenToDelete, setGardenToDelete] = useState<string | null>(null);
  
  type TabType = 'foyer' | 'members' | 'voice' | 'text';
  const [activeTab, setActiveTab] = useState<TabType>('foyer');

  const [userMember, setUserMember] = useState<any>(null);

  const isMember = joinedTowers.some((t) => t.id === towerId);
  const isOwner = tower?.ownerId === session?.user?.id;
  const isTowerMember = isOwner || isMember;
  const hasAccess = isTowerMember || (tower && tower.isPublic);

  const canCreate = isTowerMember && hasPermission(userMember?.role || 'cadet', 'create_room', session?.user?.email);
  const canManage = isTowerMember && (userMember?.role === 'founder' || userMember?.role === 'commander');

  const handleDeleteRoom = async () => {
    if (!roomToDelete) return;
    const { deleteDoc } = await import('firebase/firestore');
    try {
      await deleteDoc(doc(db, 'rooms', roomToDelete));
      toast.success('Oda başarıyla silindi.');
    } catch (e) {
      toast.error('Oda silinirken bir hata oluştu!');
    } finally {
      setRoomToDelete(null);
    }
  };

  const handleDeleteGarden = async () => {
    if (!gardenToDelete) return;
    const { deleteDoc } = await import('firebase/firestore');
    try {
      await deleteDoc(doc(db, 'innerGardens', gardenToDelete));
      toast.success('İç bahçe başarıyla silindi.');
    } catch (e) {
      toast.error('İç bahçe silinirken bir hata oluştu!');
    } finally {
      setGardenToDelete(null);
    }
  };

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
      const unsubMember = onSnapshot(doc(db, 'towerMembers', memberId), (snap) => {
        if (snap.exists()) {
          setUserMember(snap.data());
        } else {
          setUserMember(null);
        }
      });
      return () => unsubMember();
    }
  }, [towerId, session]);

  // Auth and Auto-Join Logic
  const [isJoining, setIsJoining] = useState(false);
  const hasAttemptedJoin = useRef(false);

  useEffect(() => {
    // 1. If not logged in and attempted to access a tower, redirect to login
    if (session === null && !loading && tower) {
      const currentUrl = encodeURIComponent(`/tower/${towerId}`);
      router.push(`/login?callbackUrl=${currentUrl}`);
      return;
    }

    // 2. If logged in but not a member, auto-join as cadet (direct links are effectively invitations)
    if (session?.user && tower && !loading && !isTowerMember && !isJoining && !hasAttemptedJoin.current) {
      setIsJoining(true);
      hasAttemptedJoin.current = true;
      joinTower(towerId).finally(() => {
        // We keep isJoining true for a moment to allow Firestore to sync the member doc
        setTimeout(() => setIsJoining(false), 2000);
      });
    }
  }, [session, loading, tower, towerId, isTowerMember, isJoining, joinTower, router]);

  if (loading && !tower) {
    return (
      <div style={{ padding: 40, display: 'flex', justifyContent: 'center' }}>
        <div style={{ width: '100%', maxWidth: 800, height: 400, borderRadius: 24, background: 'rgba(255,255,255,0.05)' }} />
      </div>
    );
  }

  if (!hasAccess && !loading && !isJoining) {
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

  if (isJoining) {
    return (
      <div style={{ padding: 40, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '60vh', gap: 20 }}>
        <div style={{ 
          width: 48, height: 48, borderRadius: '50%', 
          border: '3px solid var(--accent-primary-muted)', 
          borderTopColor: 'var(--accent-primary)',
          animation: 'spin 1s linear infinite' 
        }} />
        <p style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>Kuleye giriş yapılıyor...</p>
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
                <span>{isSuper(tower?.ownerId === session?.user?.id ? session?.user?.email : null) ? 'GENERAL' : 'FOUNDER'}: <strong>
                  <Link 
                    href={`/profile/${tower?.ownerId}`}
                    style={{ 
                      textDecoration: 'none', 
                      color: 'inherit',
                      cursor: 'pointer'
                    }}
                    onMouseEnter={(e: any) => (e.currentTarget.style.textDecoration = 'underline')}
                    onMouseLeave={(e: any) => (e.currentTarget.style.textDecoration = 'none')}
                  >
                    {tower?.ownerName}
                  </Link>
                </strong></span>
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

      {/* Tabs Navigation */}
      <div style={{ 
        borderBottom: '1px solid var(--border-subtle)', 
        background: 'var(--bg-surface)', 
        padding: '0 40px',
        display: 'flex',
        justifyContent: 'center'
      }}>
        <div style={{ display: 'flex', gap: '8px', maxWidth: 1200, width: '100%', overflowX: 'auto' }}>
          {[
            { id: 'foyer', label: 'Duyurular & Aktiviteler', icon: Sparkles },
            { id: 'members', label: 'Konsey & Üyeler', icon: Users },
            { id: 'voice', label: 'Sesli Kanallar', icon: Radio },
            { id: 'text', label: 'İç Bahçeler', icon: Leaf },
          ].map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as TabType)}
                style={{
                  padding: '16px 24px',
                  background: 'none',
                  border: 'none',
                  borderBottom: isActive ? `3px solid var(--accent-primary)` : '3px solid transparent',
                  color: isActive ? 'var(--accent-primary)' : 'var(--text-secondary)',
                  fontWeight: isActive ? 800 : 600,
                  fontSize: '14px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                  whiteSpace: 'nowrap'
                }}
              >
                <tab.icon size={16} />
                {tab.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Tab Content Area */}
      <div className="tower-section" style={{ flex: 1, paddingTop: '32px', paddingBottom: '48px' }}>
        <div className="tower-content" style={{ maxWidth: 1200, margin: '0 auto' }}>
          
          {/* TAB 1: DUYURULAR VE AKTİVİTELER */}
          {activeTab === 'foyer' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '32px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <h3 style={{ fontSize: '18px', fontWeight: 900, color: 'var(--text-primary)', marginBottom: 4 }}>Kule Panosu</h3>
                  <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: 0 }}>Komutanlar tarafından yayınlanan duyurular ve kule kayıtları.</p>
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

              {tower?.description && (
                <div style={{ padding: '24px', borderRadius: '24px', background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}>
                  <p style={{ fontSize: '14px', color: 'var(--text-secondary)', lineHeight: '1.6', fontWeight: 500, fontStyle: 'italic', margin: 0 }}>
                    "{tower.description}"
                  </p>
                </div>
              )}

              <FoyerChat towerId={towerId} userRole={userMember?.role} />
            </div>
          )}

          {/* TAB 2: KONSEY VE ÜYELER */}
          {activeTab === 'members' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
              <div style={{ marginBottom: 8 }}>
                <h3 style={{ fontSize: '18px', fontWeight: 900, color: 'var(--text-primary)', marginBottom: 4 }}>Kule Konseyi</h3>
                <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: 0 }}>Hiyerarşiye göre listelenen tüm kule üyeleri.</p>
              </div>
              <TowerMembersList towerId={towerId} />
            </div>
          )}

          {/* TAB 3: SESLİ KANALLAR */}
          {activeTab === 'voice' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <div>
                  <h3 style={{ fontSize: '18px', fontWeight: 900, color: 'var(--text-primary)', marginBottom: 4 }}>Sesli Odalar</h3>
                  <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: 0 }}>Kuledeki mevcut aktif iletişim odaları.</p>
                </div>
                {canCreate && (
                  <button 
                    onClick={() => setShowCreateModal(true)}
                    className="btn btn-primary"
                    style={{ gap: 8, padding: '8px 16px', fontSize: 13 }}
                  >
                    <Plus size={16} /> Oda Aç
                  </button>
                )}
              </div>
              
              <div style={{ display: 'grid', gap: '12px' }}>
                {visibleRooms.map((room, i) => (
                  <RoomCard 
                    key={room.id} 
                    room={room} 
                    index={i} 
                    isTowerMember={isTowerMember} 
                    canManage={canManage}
                    onDelete={(id) => setRoomToDelete(id)}
                    onEdit={(r) => { setEditRoom(r); setShowCreateModal(true); }}
                  />
                ))}
                {visibleRooms.length === 0 && (
                  <div style={{ padding: 40, textAlign: 'center', background: 'var(--bg-elevated)', borderRadius: 24, border: '1px dashed var(--border-subtle)' }}>
                     <Radio size={32} color="var(--text-muted)" style={{ marginBottom: 12 }} />
                     <h4 style={{ color: 'var(--text-primary)', fontWeight: 800 }}>Henüz Sesli Oda Yok</h4>
                     <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>Görünüşe göre burada hiç sesli kanal açılmamış.</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: İÇ BAHÇELER (METİN) */}
          {activeTab === 'text' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <div>
                  <h3 style={{ fontSize: '18px', fontWeight: 900, color: 'var(--text-primary)', marginBottom: 4 }}>İç Bahçeler</h3>
                  <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: 0 }}>Sadece üyelerin okuyup yazabileceği silinmeyen metin kanalları.</p>
                </div>
                {canCreate && (
                  <button 
                    onClick={() => setShowGardenModal(true)}
                    className="btn btn-primary"
                    style={{ gap: 8, padding: '8px 16px', fontSize: 13, background: 'rgba(16,185,129,0.1)', color: '#10B981', border: '1px solid rgba(16,185,129,0.2)' }}
                  >
                    <Leaf size={16} /> Bahçe Kur
                  </button>
                )}
              </div>

              <div style={{ display: 'grid', gap: '12px' }}>
                {textChannels.map(garden => (
                  <div key={garden.id} style={{ display: 'flex', gap: '8px' }}>
                    <Link href={`/tower/${towerId}/garden/${garden.id}`} style={{ textDecoration: 'none', flex: 1 }}>
                      <div style={{ padding: '20px', borderRadius: '16px', background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '16px', transition: 'all 0.2s', height: '100%' }}>
                        <div style={{ width: 40, height: 40, borderRadius: 12, background: 'rgba(16,185,129,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <MessageSquare size={18} color="#10B981" />
                        </div>
                        <div>
                          <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--text-primary)', marginBottom: 2 }}>{garden.name}</div>
                          <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>İç bahçede sohbete katıl</div>
                        </div>
                      </div>
                    </Link>
                    
                    {canManage && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '8px 0' }}>
                        <button 
                          onClick={() => { setEditGarden(garden); setShowGardenModal(true); }}
                          className="btn btn-icon btn-ghost"
                          style={{ width: 32, height: 32, background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
                          title="Bahçeyi Düzenle"
                        >
                          <Settings size={14} color="var(--text-secondary)" />
                        </button>
                        <button 
                          onClick={() => setGardenToDelete(garden.id)}
                          className="btn btn-icon btn-ghost"
                          style={{ width: 32, height: 32, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.2)' }}
                          title="Bahçeyi Sil"
                        >
                          <Trash2 size={14} color="#EF4444" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
                {textChannels.length === 0 && (
                  <div style={{ padding: 40, textAlign: 'center', background: 'var(--bg-elevated)', borderRadius: 24, border: '1px dashed var(--border-subtle)' }}>
                     <Leaf size={32} color="var(--text-muted)" style={{ marginBottom: 12 }} />
                     <h4 style={{ color: 'var(--text-primary)', fontWeight: 800 }}>Bahçe Kurulmamış</h4>
                     <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>Kulende kalıcı yazışmalar için henüz bir iç bahçe açılmamış.</p>
                  </div>
                )}
              </div>
            </div>
          )}

        </div>
      </div>

      {showGardenModal && session?.user && tower && (
        <CreateGardenModal 
          onClose={() => { setShowGardenModal(false); setEditGarden(null); }} 
          userId={session.user.id || session.user.email || ''} 
          userName={session.user.name || ''} 
          towerId={tower.id} 
          editGarden={editGarden}
        />
      )}
      {showCreateModal && session?.user && tower && (
        <CreateRoomModal 
          onClose={() => { setShowCreateModal(false); setEditRoom(null); }} 
          userId={session.user.id || session.user.email || ''} 
          userName={session.user.name || ''} 
          towerId={tower.id} 
          isTowerPublic={tower.isPublic} 
          editRoom={editRoom}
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

      <ConfirmModal 
        isOpen={!!roomToDelete}
        onConfirm={handleDeleteRoom}
        onCancel={() => setRoomToDelete(null)}
        title="Odayı Sil"
        description="Bu sesli odayı kalıcı olarak silmek istediğinize emin misiniz? Bu işlem geri alınamaz."
        confirmText="Odayı Sil"
        variant="danger"
        icon={Trash2}
      />
      <ConfirmModal 
        isOpen={!!gardenToDelete}
        onConfirm={handleDeleteGarden}
        onCancel={() => setGardenToDelete(null)}
        title="İç Bahçeyi Sil"
        description="Bu iç bahçeyi ve içindeki tüm yazışmaları kalıcı olarak silmek istediğinize emin misiniz?"
        confirmText="Bahçeyi Sil"
        variant="danger"
        icon={Trash2}
      />
    </div>
  );
}
