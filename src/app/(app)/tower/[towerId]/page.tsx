'use client';

import { useState, useEffect, use, useRef } from 'react';
import {
  collection, onSnapshot, query, where, doc
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { Tower, Room, InnerGarden, TowerMember } from '@/types';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import { 
  Plus, Castle, Settings, Users, 
  Lock, MessageSquare, Leaf, Sparkles, Trash2, Headphones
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
import { useLoading } from '@/providers/LoadingProvider';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { motion, AnimatePresence } from 'framer-motion';

import { TowerContextMenu } from '@/components/tower/TowerContextMenu';
import { RoomContextMenu } from '@/components/room/RoomContextMenu';

export default function TowerPage({ params }: { params: Promise<{ towerId: string }> }) {
  const { towerId } = use(params);
  const { data: session, status } = useSession();
  const router = useRouter();
  const isGuest = session?.user?.id?.startsWith('guest_') || session?.user?.isGuest;
  const { setActiveTowerId, joinTower, joinedTowers, leaveTower } = useTower();
  const { showLoading, hideLoading } = useLoading();
  
  const [tower, setTower] = useState<Tower | null>(null);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [textChannels, setTextChannels] = useState<InnerGarden[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showManageModal, setShowManageModal] = useState(false);
  const [manageModalDefaultTab, setManageModalDefaultTab] = useState<'members' | 'manage_members' | 'danger'>('members');
  const [showGardenModal, setShowGardenModal] = useState(false);
  
  const [editRoom, setEditRoom] = useState<Room | null>(null);
  const [editGarden, setEditGarden] = useState<InnerGarden | null>(null);

  const [roomToDelete, setRoomToDelete] = useState<string | null>(null);
  const [gardenToDelete, setGardenToDelete] = useState<string | null>(null);

  // Context menü durumları
  const [towerContextMenu, setTowerContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [roomContextMenu, setRoomContextMenu] = useState<
    | { x: number; y: number; room: Room; type: 'voice' }
    | { x: number; y: number; room: InnerGarden; type: 'garden' }
    | null
  >(null);
  
  type TabType = 'foyer' | 'members' | 'voice' | 'text';
  const [activeTab, setActiveTab] = useState<TabType>('foyer');
  const [userMember, setUserMember] = useState<TowerMember | null>(null);

  const isMember = joinedTowers.some((t) => t.id === towerId);
  const isOwner = tower?.ownerId === session?.user?.id;
  const isTowerMember = isOwner || isMember;
  const hasAccess = isTowerMember || (tower && tower.isPublic);

  const canCreate = !isGuest && isTowerMember && hasPermission(userMember?.role || 'cadet', 'create_room', session?.user?.email);
  const canManage = !isGuest && isTowerMember && (userMember?.role === 'founder' || userMember?.role === 'commander');

  // Loginsiz ise odaları hiç render etmeden anında login sayfasına yönlendir
  useEffect(() => {
    if (status === 'unauthenticated') {
      const currentUrl = encodeURIComponent(`/tower/${towerId}`);
      router.replace(`/login?callbackUrl=${currentUrl}`);
    }
  }, [status, towerId, router]);

  useEffect(() => {
    if (status !== 'authenticated') return;
    setActiveTowerId(towerId);
  }, [status, towerId, setActiveTowerId]);

  useEffect(() => {
    if (status !== 'authenticated') return;
    if (!db) {
      setLoading(false);
      return;
    }
    const q = query(collection(db, 'towers'), where('id', '==', towerId));
    return onSnapshot(q, (snap) => {
      if (!snap.empty) setTower(snap.docs[0].data() as Tower);
    });
  }, [status, towerId]);

  useEffect(() => {
    if (status !== 'authenticated') return;
    if (!db) {
      setLoading(false);
      return;
    }
    const q = query(collection(db, 'rooms'), where('towerId', '==', towerId));
    return onSnapshot(q, (snap) => {
      const data = snap.docs.map((d) => ({ ...d.data() })) as Room[];
      setRooms(data.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)));
      setLoading(false);
    });
  }, [status, towerId]);

  useEffect(() => {
    if (status !== 'authenticated') return;
    if (!db) return;
    const q = query(collection(db, 'innerGardens'), where('towerId', '==', towerId));
    return onSnapshot(q, (snap) => {
      const data = snap.docs.map((d) => ({ id: d.id, ...d.data() })) as InnerGarden[];
      setTextChannels(data.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)));
    });
  }, [status, towerId]);

  useEffect(() => {
    if (db && (session?.user?.id || session?.user?.email)) {
      const userId = session.user.id || session.user.email || '';
      const memberId = `${towerId}_${userId}`;
      return onSnapshot(doc(db, 'towerMembers', memberId), (snap) => {
        setUserMember(snap.exists() ? (snap.data() as TowerMember) : null);
      });
    }
  }, [towerId, session]);

  const [isJoining, setIsJoining] = useState(false);
  const hasAttemptedJoin = useRef(false);

  useEffect(() => {
    if (session?.user && tower && !loading && !isTowerMember && !isJoining && !hasAttemptedJoin.current) {
      setIsJoining(true);
      hasAttemptedJoin.current = true;
      joinTower(towerId).finally(() => {
        setTimeout(() => {
          setIsJoining(false);
        }, 2000);
      });
    }
  }, [session, loading, tower, towerId, isTowerMember, isJoining, joinTower]);

  if (status === 'loading' || status === 'unauthenticated') return null;
  if (loading && !tower) return null;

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

  const handleToggleRoomPublic = async (targetRoom: Room) => {
    if (!db) {
      toast.error('Firebase bağlantısı kullanılamıyor.');
      return;
    }

    try {
      const roomRef = doc(db, 'rooms', targetRoom.id);
      const { updateDoc } = await import('firebase/firestore');
      await updateDoc(roomRef, { isPublic: !targetRoom.isPublic });
      toast.success(targetRoom.isPublic ? 'Oda özel yapıldı.' : 'Oda herkese açıldı.');
    } catch (e) {
      console.error('Oda gizliliği değiştirilemedi:', e);
      toast.error('Gizlilik ayarlanamadı.');
    }
  };

  const handleDeleteRoom = async () => {
    if (!roomToDelete) return;
    if (!db) {
      toast.error('Firebase bağlantısı kullanılamıyor.');
      return;
    }
    const { deleteDoc, updateDoc, increment, getDocs, query, where, collection } = await import('firebase/firestore');
    await deleteDoc(doc(db, 'rooms', roomToDelete));
    
    // Update tower room count (Find doc by 'id' field)
    const qTower = query(collection(db, 'towers'), where('id', '==', towerId));
    const towerSnap = await getDocs(qTower);
    
    if (!towerSnap.empty) {
      await updateDoc(towerSnap.docs[0].ref, {
        roomCount: increment(-1)
      });
    }

    toast.success('Oda başarıyla silindi.');
    setRoomToDelete(null);
  };

  const handleDeleteGarden = async () => {
    if (!gardenToDelete) return;
    if (!db) {
      toast.error('Firebase bağlantısı kullanılamıyor.');
      return;
    }
    const { deleteDoc } = await import('firebase/firestore');
    await deleteDoc(doc(db, 'innerGardens', gardenToDelete));
    toast.success('İç bahçe başarıyla silindi.');
    setGardenToDelete(null);
  };

  const visibleRooms = isTowerMember ? rooms : rooms.filter((r) => r.isPublic);

  return (
    <div style={{ height: '100%', overflowY: 'auto', display: 'flex', flexDirection: 'column', background: 'var(--bg-primary)' }}>
      <div
        className="tower-section"
        onContextMenu={(e) => {
          if (tower) {
            e.preventDefault();
            setTowerContextMenu({ x: e.clientX, y: e.clientY });
          }
        }}
        style={{
          paddingTop: '48px',
          paddingBottom: '48px',
          background: 'linear-gradient(to bottom, color-mix(in srgb, var(--accent-primary) 20%, transparent), transparent)',
          borderBottom: '1px solid var(--border-subtle)',
          position: 'relative'
        }}
      >
        <div className="tower-content" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '32px' }}>
          <div style={{ display: 'flex', gap: '24px', alignItems: 'center' }}>
            <div style={{ width: '100px', height: '100px', borderRadius: '28px', backgroundColor: 'var(--accent-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '40px', fontWeight: 900, color: 'white', boxShadow: '0 20px 40px rgba(0,0,0,0.3)' }}>
              {tower?.shortName || tower?.name.substring(0, 1).toUpperCase()}
            </div>
            <div>
              <h1 style={{ fontSize: '36px', fontWeight: 900, margin: '0 0 8px' }}>{tower?.name}</h1>
              <div style={{ display: 'flex', gap: '16px', alignItems: 'center', fontSize: '13px', color: 'var(--text-muted)' }}>
                <div style={{ background: 'var(--bg-elevated)', padding: '4px 10px', borderRadius: '8px', color: 'var(--accent-primary)', fontWeight: 800 }}>{tower?.uniqueId}</div>
                <span>{isSuper(session?.user?.email) ? 'GENERAL' : 'FOUNDER'}: <strong>{tower?.ownerName}</strong></span>
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '12px' }}>
            {isTowerMember && (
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
            )}
            {!isTowerMember && tower && (
              <button onClick={() => joinTower(tower.id)} style={{ height: '56px', padding: '0 32px', borderRadius: '16px', border: 'none', background: 'var(--accent-primary)', color: 'black', fontWeight: 900, fontSize: '16px', cursor: 'pointer' }}>KULEYE KATIL</button>
            )}
          </div>
        </div>
      </div>

      <div style={{ borderBottom: '1px solid var(--border-subtle)', background: 'var(--bg-surface)', padding: '0 40px', display: 'flex', justifyContent: 'center' }}>
        <div style={{ display: 'flex', gap: '8px', maxWidth: 1200, width: '100%', overflowX: 'auto' }}>
          {[
            { id: 'foyer', label: 'Duyurular & Aktiviteler', icon: Sparkles },
            { id: 'members', label: 'Konsey & Üyeler', icon: Users },
            { id: 'voice', label: 'Sesli Kanallar', icon: Headphones },
            { id: 'text', label: 'İç Bahçeler', icon: Leaf },
          ].map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button key={tab.id} onClick={() => setActiveTab(tab.id as TabType)} style={{ padding: '16px 24px', background: 'none', border: 'none', borderBottom: isActive ? `3px solid var(--accent-primary)` : '3px solid transparent', color: isActive ? 'var(--accent-primary)' : 'var(--text-secondary)', fontSize: '14px', display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', opacity: isActive ? 1 : 0.7 }}>
                <tab.icon size={16} />
                <span style={{ fontWeight: isActive ? 800 : 500 }}>{tab.label}</span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="tower-section" style={{ flex: 1, paddingTop: '32px', paddingBottom: '48px' }}>
        <div className="tower-content" style={{ maxWidth: 1200, margin: '0 auto', minHeight: '400px' }}>
          <AnimatePresence mode="wait">
            {activeTab === 'foyer' && (
              <motion.div key="foyer" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 10 }} transition={{ duration: 0.2 }} style={{ display: 'flex', flexDirection: 'column', gap: '32px' }}>
                <FoyerChat towerId={towerId} userRole={userMember?.role} />
              </motion.div>
            )}
            {activeTab === 'members' && (
              <motion.div key="members" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 10 }} transition={{ duration: 0.2 }} style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
                <TowerMembersList towerId={towerId} />
              </motion.div>
            )}
            {activeTab === 'voice' && (
              <motion.div key="voice" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 10 }} transition={{ duration: 0.2 }} style={{ display: 'grid', gap: '12px' }}>
                {visibleRooms.map((room, i) => (
                  <div
                    key={room.id}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setRoomContextMenu({ x: e.clientX, y: e.clientY, room, type: 'voice' });
                    }}
                  >
                    <RoomCard
                      room={room}
                      index={i}
                      isTowerMember={isTowerMember}
                      canManage={canManage}
                      onDelete={(id) => setRoomToDelete(id)}
                      onEdit={(r) => { setEditRoom(r); setShowCreateModal(true); }}
                    />
                  </div>
                ))}
              </motion.div>
            )}
            {activeTab === 'text' && (
              <motion.div key="text" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 10 }} transition={{ duration: 0.2 }} style={{ display: 'grid', gap: '12px' }}>
                {textChannels.map(garden => (
                   <Link
                     key={garden.id}
                     href={`/tower/${towerId}/garden/${garden.id}`}
                     onContextMenu={(e) => {
                       e.preventDefault();
                       e.stopPropagation();
                       setRoomContextMenu({ x: e.clientX, y: e.clientY, room: garden, type: 'garden' });
                     }}
                     style={{ textDecoration: 'none' }}
                   >
                     <div style={{ padding: '20px', borderRadius: '16px', background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '16px' }}>
                        <Leaf size={18} color="#10B981" />
                        <span style={{ fontWeight: 800 }}>{garden.name}</span>
                     </div>
                   </Link>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {showGardenModal && session?.user && tower && (
        <CreateGardenModal onClose={() => { setShowGardenModal(false); setEditGarden(null); }} userId={session.user.id || session.user.email || ''} userName={session.user.name || ''} towerId={tower.id} editGarden={editGarden} />
      )}
      {showCreateModal && session?.user && tower && (
        <CreateRoomModal onClose={() => { setShowCreateModal(false); setEditRoom(null); }} userId={session.user.id || session.user.email || ''} userName={session.user.name || ''} towerId={tower.id} isTowerPublic={tower.isPublic} editRoom={editRoom} />
      )}
      {showManageModal && tower && session?.user && (
        <TowerManageModal tower={tower} userId={session.user.id || session.user.email || ''} isOwner={isOwner} defaultTab={manageModalDefaultTab} onClose={() => { setShowManageModal(false); setManageModalDefaultTab('members'); }} onLeave={() => { leaveTower(tower.id); router.push('/lobby'); }} onDelete={() => { setActiveTowerId(null); router.push('/lobby'); }} />
      )}

      {/* Kule Sağ Tık Context Menüsü */}
      <AnimatePresence>
        {towerContextMenu && tower && (
          <TowerContextMenu
            tower={tower}
            x={towerContextMenu.x}
            y={towerContextMenu.y}
            currentUserMember={userMember}
            currentUserEmail={session?.user?.email}
            isOwner={isOwner}
            isSuperAdmin={isSuper(session?.user?.email)}
            onManage={() => { setManageModalDefaultTab('members'); setShowManageModal(true); }}
            onLeave={() => { leaveTower(tower.id); router.push('/lobby'); }}
            onDelete={() => { setManageModalDefaultTab('danger'); setShowManageModal(true); }}
            onCreateRoom={() => setShowCreateModal(true)}
            onCreateGarden={() => setShowGardenModal(true)}
            onClose={() => setTowerContextMenu(null)}
          />
        )}
      </AnimatePresence>

      {/* Oda / Kanal Sağ Tık Context Menüsü */}
      <AnimatePresence>
        {roomContextMenu && tower && (
          <RoomContextMenu
            room={roomContextMenu.room}
            type={roomContextMenu.type}
            x={roomContextMenu.x}
            y={roomContextMenu.y}
            currentUserMember={userMember}
            currentUserEmail={session?.user?.email}
            currentUserId={session?.user?.id}
            isTowerOwner={isOwner}
            isSuperAdmin={isSuper(session?.user?.email)}
            onJoin={() => {
              if (roomContextMenu.type === 'voice') {
                router.push(`/room/${roomContextMenu.room.id}`);
              } else {
                router.push(`/tower/${towerId}/garden/${roomContextMenu.room.id}`);
              }
            }}
            onEdit={() => {
              if (roomContextMenu.type === 'voice') {
                setEditRoom(roomContextMenu.room);
                setShowCreateModal(true);
              }
            }}
            onDelete={() => {
              if (roomContextMenu.type === 'voice') {
                setRoomToDelete(roomContextMenu.room.id);
              } else {
                setGardenToDelete(roomContextMenu.room.id);
              }
            }}
            onTogglePublic={() => {
              if (roomContextMenu.type === 'voice') {
                handleToggleRoomPublic(roomContextMenu.room);
              }
            }}
            onClose={() => setRoomContextMenu(null)}
          />
        )}
      </AnimatePresence>

      <ConfirmModal isOpen={!!roomToDelete} onConfirm={handleDeleteRoom} onCancel={() => setRoomToDelete(null)} title="Odayı Sil" description="Bu odayı kalıcı olarak silmek istediğinize emin misiniz?" confirmText="Odayı Sil" variant="danger" />
      <ConfirmModal isOpen={!!gardenToDelete} onConfirm={handleDeleteGarden} onCancel={() => setGardenToDelete(null)} title="İç Bahçeyi Sil" description="Bu iç bahçeyi silmek istediğinize emin misiniz?" confirmText="Bahçeyi Sil" variant="danger" />
    </div>
  );
}
