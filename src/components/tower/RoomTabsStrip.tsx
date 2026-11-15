'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { AnimatePresence } from 'framer-motion';
import { Headphones, MessagesSquare, Plus, Lock, Leaf } from 'lucide-react';
import { UserAvatar, avatarById, ensureVisitAvatar } from '@/components/ui/UserAvatar';
import { useTower } from '@/providers/TowerProvider';
import { useVoiceGlobal } from '@/providers/VoiceProvider';
import { useLoading } from '@/providers/LoadingProvider';
import { useTowerData } from '@/hooks/useTowerData';
import { useTowerModeration } from '@/hooks/useTowerModeration';
import { hasPermission, isSuper } from '@/lib/roles';
import Tooltip from '@/components/ui/Tooltip';
import { ConfirmLeaveModal } from '@/components/room/ConfirmLeaveModal';
import { RoomContextMenu } from '@/components/room/RoomContextMenu';
import { CreateRoomModal } from '@/components/room/CreateRoomModal';
import { CreateGardenModal } from '@/components/tower/CreateGardenModal';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import type { InnerGarden, Room, RoomPresence } from '@/types';

interface RoomTabsStripProps {
  towerId: string;
  mode: 'voice' | 'text';
  /** Şu an açık olan oda / bahçe id'si */
  activeId?: string | null;
  /** Şeridin sağ ucuna yerleşen araçlar (ör. oda sayfasında katılımcı / paylaş / sohbet) */
  rightSlot?: React.ReactNode;
}

/**
 * Sesli ya da metin odalarını yukarıda yan yana, birbirinden ayrık sekme
 * butonları olarak listeler. Sekmeye tıklamak odaya girer; altta oda ekranı kalır.
 */
export function RoomTabsStrip({ towerId, mode, activeId, rightSlot }: RoomTabsStripProps) {
  const { data: session } = useSession();
  const router = useRouter();
  const { joinedTowers } = useTower();
  const { activeRoomId, leaveRoom } = useVoiceGlobal();
  const { showLoading } = useLoading();
  const { tower, rooms, gardens, roomPresences, userMember } = useTowerData(towerId);
  const { deleteRoom, deleteGarden, toggleRoomPublic } = useTowerModeration({ towerId, tower, rooms });

  const [pendingRoomId, setPendingRoomId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; room: Room | InnerGarden; type: 'voice' | 'garden' } | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [editRoom, setEditRoom] = useState<Room | null>(null);
  const [toDelete, setToDelete] = useState<{ id: string; type: 'voice' | 'garden' } | null>(null);

  const isGuest = session?.user?.id?.startsWith('guest_') || (session?.user as { isGuest?: boolean } | undefined)?.isGuest;
  const isOwner = tower?.ownerId === session?.user?.id;
  const isMember = isOwner || joinedTowers.some(t => t.id === towerId);
  const canCreate = !isGuest && isMember && hasPermission(userMember?.role || 'cadet', mode === 'voice' ? 'create_room' : 'create_garden', session?.user?.email);

  // Oda başına canlı katılımcılar (hook zaten canlı kayıtları süzer)
  const liveByRoom = useMemo(() => {
    const map: Record<string, RoomPresence[]> = {};
    for (const p of roomPresences) {
      (map[p.roomId] ||= []).push(p);
    }
    return map;
  }, [roomPresences]);

  const visibleRooms = isMember ? rooms : rooms.filter(r => r.isPublic);

  const goToRoom = (roomId: string) => {
    if (activeRoomId && activeRoomId !== roomId) {
      setPendingRoomId(roomId);
      return;
    }
    router.push(`/room/${roomId}`);
  };

  const switchRoom = () => {
    if (!pendingRoomId) return;
    showLoading('Odaya Geçiliyor...', { hideOnRouteChange: true });
    leaveRoom();
    const next = pendingRoomId;
    setPendingRoomId(null);
    router.push(`/room/${next}`);
  };

  const accent = 'var(--accent-primary)';

  return (
    <div className="room-tabs" style={{ ['--tabs-accent' as string]: accent }}>
      <div className="room-tabs-title">
        <span className="room-tab-icon">
          {mode === 'voice' ? <Headphones size={15} /> : <MessagesSquare size={15} />}
        </span>
        <span className="room-tabs-title-label">{mode === 'voice' ? 'Sesli Odalar' : 'Metin Odaları'}</span>
      </div>

      <div className="room-tabs-scroll no-scrollbar">
        {mode === 'voice' && visibleRooms.map(room => {
          const isActive = activeId === room.id;
          const isConnected = activeRoomId === room.id;
          const people = liveByRoom[room.id] || [];
          const count = people.length;
          const subline = isConnected
            ? 'Bağlısın'
            : count > 0
              ? `${count} kişi seste`
              : 'Boş';
          return (
            <button
              key={room.id}
              onClick={() => goToRoom(room.id)}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setContextMenu({ x: e.clientX, y: e.clientY, room, type: 'voice' });
              }}
              className={`room-tab ${isActive ? 'active' : ''} ${isConnected ? 'connected' : ''} ${count > 0 ? 'busy' : ''}`}
              title={room.description || room.name}
            >
              <span className="room-tab-icon">
                {!room.isPublic ? <Lock size={15} /> : <Headphones size={15} />}
              </span>
              <span className="room-tab-body">
                <span className="room-tab-name">{room.name}</span>
                <span className="room-tab-sub">
                  {(isConnected || count > 0) && <span className="room-tab-sub-dot" />}
                  {subline}
                </span>
              </span>
              {count > 0 && (
                <span className="room-tab-people" aria-label={`${count} katılımcı`}>
                  {people.slice(0, 3).map(p => (
                    <span key={p.userId} className={`room-tab-person ${p.isSpeaking ? 'speaking' : ''}`} title={p.name}>
                      <UserAvatar
                        seed={p.userId || p.name || '?'}
                        portrait={
                          p.userId === (session?.user?.id || session?.user?.email) && activeRoomId === room.id
                            ? avatarById(ensureVisitAvatar(room.id, p.userId))
                            : (p.avatarId ? avatarById(p.avatarId) : undefined)
                        }
                      />
                    </span>
                  ))}
                  {count > 3 && <span className="room-tab-person more">+{count - 3}</span>}
                </span>
              )}
            </button>
          );
        })}

        {mode === 'text' && gardens.map(garden => {
          const isActive = activeId === garden.id;
          return (
            <Link
              key={garden.id}
              href={`/tower/${towerId}/garden/${garden.id}`}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setContextMenu({ x: e.clientX, y: e.clientY, room: garden, type: 'garden' });
              }}
              className={`room-tab ${isActive ? 'active' : ''}`}
              title={garden.description || garden.name}
            >
              <span className="room-tab-icon"><Leaf size={15} /></span>
              <span className="room-tab-body">
                <span className="room-tab-name">{garden.name}</span>
                <span className="room-tab-sub">Metin odası</span>
              </span>
            </Link>
          );
        })}

        {((mode === 'voice' && visibleRooms.length === 0) || (mode === 'text' && gardens.length === 0)) && (
          <span className="room-tabs-empty">Henüz oda yok.</span>
        )}
      </div>

      {canCreate && (
        <Tooltip content={mode === 'voice' ? 'Oda Oluştur' : 'İç Bahçe Kur'} position="bottom">
          <button onClick={() => setShowCreate(true)} className="room-tab-add" aria-label="Yeni oda">
            <Plus size={16} />
          </button>
        </Tooltip>
      )}

      {rightSlot && (
        <>
          <span className="room-tabs-divider" />
          {rightSlot}
        </>
      )}

      {/* Oda değiştirme onayı */}
      <AnimatePresence>
        {pendingRoomId && (
          <ConfirmLeaveModal
            onConfirm={switchRoom}
            onCancel={() => setPendingRoomId(null)}
            title="Oda Değiştirilecek"
            description="Şu anki sesli odanızı terk edip başka bir odaya katılmak istediğinize emin misiniz?"
          />
        )}
      </AnimatePresence>

      {/* Sağ tık menüsü */}
      <AnimatePresence>
        {contextMenu && (
          <RoomContextMenu
            room={contextMenu.room}
            type={contextMenu.type}
            x={contextMenu.x}
            y={contextMenu.y}
            currentUserMember={userMember}
            currentUserEmail={session?.user?.email}
            currentUserId={session?.user?.id}
            isTowerOwner={isOwner}
            isSuperAdmin={isSuper(session?.user?.email)}
            onJoin={() => {
              if (contextMenu.type === 'voice') goToRoom(contextMenu.room.id);
              else router.push(`/tower/${towerId}/garden/${contextMenu.room.id}`);
            }}
            onEdit={() => {
              if (contextMenu.type === 'voice') setEditRoom(contextMenu.room as Room);
            }}
            onDelete={() => setToDelete({ id: contextMenu.room.id, type: contextMenu.type })}
            onTogglePublic={() => {
              if (contextMenu.type === 'voice') toggleRoomPublic(contextMenu.room as Room);
            }}
            onClose={() => setContextMenu(null)}
          />
        )}
      </AnimatePresence>

      {/* Oluştur / düzenle modalları */}
      {showCreate && session && mode === 'voice' && (
        <CreateRoomModal
          onClose={() => setShowCreate(false)}
          userId={session.user?.id || session.user?.email || ''}
          userName={session.user?.name || 'Kullanıcı'}
          towerId={towerId}
          isTowerPublic={tower?.isPublic ?? true}
        />
      )}
      {showCreate && session && mode === 'text' && (
        <CreateGardenModal
          onClose={() => setShowCreate(false)}
          userId={session.user?.id || session.user?.email || ''}
          userName={session.user?.name || 'Kullanıcı'}
          towerId={towerId}
        />
      )}
      <AnimatePresence>
        {editRoom && session && (
          <CreateRoomModal
            onClose={() => setEditRoom(null)}
            userId={session.user?.id || session.user?.email || ''}
            userName={session.user?.name || 'Kullanıcı'}
            towerId={towerId}
            isTowerPublic={tower?.isPublic ?? true}
            editRoom={editRoom}
          />
        )}
      </AnimatePresence>

      <ConfirmModal
        isOpen={!!toDelete}
        onConfirm={async () => {
          if (!toDelete) return;
          if (toDelete.type === 'voice') await deleteRoom(toDelete.id);
          else await deleteGarden(toDelete.id);
          setToDelete(null);
        }}
        onCancel={() => setToDelete(null)}
        title={toDelete?.type === 'voice' ? 'Odayı Sil' : 'İç Bahçeyi Sil'}
        description={toDelete?.type === 'voice'
          ? 'Bu odayı kalıcı olarak silmek istediğinize emin misiniz?'
          : 'Bu iç bahçeyi silmek istediğinize emin misiniz?'}
        confirmText={toDelete?.type === 'voice' ? 'Odayı Sil' : 'Bahçeyi Sil'}
        variant="danger"
      />
    </div>
  );
}
