'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { AnimatePresence } from 'framer-motion';
import { Headphones, Lock, MicOff, Plus, ArrowRight, Monitor, MoreHorizontal } from 'lucide-react';
import { useVoiceGlobal } from '@/providers/VoiceProvider';
import { useLoading } from '@/providers/LoadingProvider';
import { useTowerModeration } from '@/hooks/useTowerModeration';
import { hasPermission, isSuper } from '@/lib/roles';
import { ParticipantContextMenu } from '@/components/room/ParticipantContextMenu';
import { RoomContextMenu } from '@/components/room/RoomContextMenu';
import { ConfirmLeaveModal } from '@/components/room/ConfirmLeaveModal';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { CreateRoomModal } from '@/components/room/CreateRoomModal';
import { csMapById } from '@/lib/cs-maps';
import { UserAvatar, avatarById, ensureVisitAvatar } from '@/components/ui/UserAvatar';
import type { Room, RoomPresence, Tower, TowerMember } from '@/types';

interface OverviewParticipant {
  identity: string;
  name: string;
  isSpeaking: boolean;
  isMuted: boolean;
  isLocal: boolean;
  isScreenSharing?: boolean;
  roomId: string;
  avatarId?: string;
}

interface VoiceRoomsOverviewProps {
  towerId: string;
  tower: Tower | null;
  rooms: Room[];
  roomPresences: RoomPresence[];
  towerMembers: TowerMember[];
  userMember: TowerMember | null;
  canCreate: boolean;
}

/**
 * Sesli Odalar sayfasının ana içeriği: eski sol menüde görünen oda +
 * katılımcı listesi artık burada, geniş içerik alanında gösterilir.
 */
export function VoiceRoomsOverview({
  towerId, tower, rooms, roomPresences, towerMembers, userMember, canCreate,
}: VoiceRoomsOverviewProps) {
  const { data: session } = useSession();
  const router = useRouter();
  const { showLoading } = useLoading();
  const {
    activeRoomId, participants, leaveRoom,
    participantVolumes, setParticipantVolume, steamPresences,
  } = useVoiceGlobal();
  const { kickParticipant, punish, removeFromTower, deleteRoom, toggleRoomPublic } = useTowerModeration({ towerId, tower, rooms });

  const [pendingRoomId, setPendingRoomId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; participant: OverviewParticipant } | null>(null);
  const [roomMenu, setRoomMenu] = useState<{ x: number; y: number; room: Room } | null>(null);
  const [roomToDelete, setRoomToDelete] = useState<Room | null>(null);
  const [editRoom, setEditRoom] = useState<Room | null>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);

  const myId = session?.user?.id || session?.user?.email;
  const isOwner = tower?.ownerId === session?.user?.id;
  const isSuperAdmin = isSuper(session?.user?.email);
  const canManageRooms = !!(
    isSuperAdmin
    || isOwner
    || hasPermission(userMember?.role || 'cadet', 'manage', session?.user?.email)
  );

  // Menü dışına tıklanınca kapat
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (contextMenuRef.current && !contextMenuRef.current.contains(event.target as Node)) {
        setContextMenu(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Oda -> katılımcı listesi (aktif odada LiveKit, diğerlerinde canlı Firestore presence)
  const participantsByRoom = useMemo(() => {
    const map: Record<string, OverviewParticipant[]> = {};
    for (const room of rooms) {
      if (room.id === activeRoomId) {
        map[room.id] = participants.map(p => ({
          identity: p.identity,
          name: p.name || p.identity,
          isSpeaking: p.isSpeaking,
          isMuted: !p.isMicrophoneEnabled,
          isLocal: p.isLocal,
          isScreenSharing: p.isScreenShareEnabled,
          roomId: room.id,
          avatarId: p.isLocal && myId ? ensureVisitAvatar(room.id, myId) : roomPresences.find(r => r.roomId === room.id && r.userId === p.identity)?.avatarId,
        }));
      } else {
        map[room.id] = roomPresences
          .filter(p => p.roomId === room.id)
          .map(p => ({
            identity: p.userId,
            name: p.name || 'Kullanıcı',
            isSpeaking: p.isSpeaking,
            isMuted: p.isMuted,
            isLocal: p.userId === myId,
            roomId: room.id,
            avatarId: p.userId === myId && activeRoomId === room.id ? ensureVisitAvatar(room.id, myId) : p.avatarId,
          }));
      }
    }
    return map;
  }, [rooms, activeRoomId, participants, roomPresences, myId]);

  const goToRoom = (roomId: string) => {
    if (activeRoomId && activeRoomId !== roomId) {
      setPendingRoomId(roomId);
      return;
    }
    router.push(`/room/${roomId}`);
  };

  const switchRoom = () => {
    if (!pendingRoomId) return;
    // Yeni oda sayfası kendi "Odaya bağlanılıyor" katmanını açar; bu katman
    // kesintisiz ona devrolur.
    showLoading('Odaya Geçiliyor...', { hideOnRouteChange: true });
    leaveRoom();
    const next = pendingRoomId;
    setPendingRoomId(null);
    router.push(`/room/${next}`);
  };

  const openParticipantMenu = (e: React.MouseEvent, participant: OverviewParticipant) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu({ x: e.clientX, y: e.clientY, participant });
  };

  const openRoomMenu = (e: React.MouseEvent, room: Room) => {
    e.preventDefault();
    e.stopPropagation();
    setRoomMenu({ x: e.clientX, y: e.clientY, room });
  };

  const canManageThisRoom = (room: Room) => (
    canManageRooms || !!(myId && room.createdBy === myId)
  );

  if (rooms.length === 0) {
    return (
      <div className="voice-overview-empty animate-fade-in">
        <div className="voice-overview-empty-icon"><Headphones size={40} strokeWidth={1.5} /></div>
        <h3>Henüz sesli oda yok</h3>
        <p>Bu kulede ilk sesli odayı açarak sohbeti başlat.</p>
        {canCreate && (
          <button onClick={() => setShowCreate(true)} className="btn btn-primary" style={{ borderRadius: 12 }}>
            <Plus size={16} /> Oda Aç
          </button>
        )}
        {showCreate && session && (
          <CreateRoomModal
            onClose={() => setShowCreate(false)}
            userId={session.user?.id || session.user?.email || ''}
            userName={session.user?.name || 'Kullanıcı'}
            towerId={towerId}
            isTowerPublic={tower?.isPublic ?? true}
          />
        )}
      </div>
    );
  }

  return (
    <div className="voice-overview">
      {rooms.map((room, i) => {
        const list = participantsByRoom[room.id] || [];
        const isConnected = activeRoomId === room.id;
        const isFull = room.maxParticipants > 0 && list.length >= room.maxParticipants;
        const stateClass = isConnected ? 'connected' : isFull ? 'full' : list.length > 0 ? 'live' : '';
        const map = csMapById(room.mapTheme);
        return (
          <section
            key={room.id}
            role="button"
            tabIndex={0}
            aria-label={isConnected ? `${room.name} odasına dön` : `${room.name} odasına katıl`}
            onClick={() => goToRoom(room.id)}
            onContextMenu={(e) => openRoomMenu(e, room)}
            onKeyDown={(e) => {
              if (e.target !== e.currentTarget) return;
              if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goToRoom(room.id); }
            }}
            className={`voice-room-panel animate-fade-in-up ${stateClass}`}
            style={{ animationDelay: `${i * 0.04}s` }}
          >
            <div className="voice-room-photo" style={{ backgroundImage: `url('${map.image}')` }} aria-hidden />
            <div className="voice-room-shade" aria-hidden />
            <div className="voice-room-main">
            <header className="voice-room-panel-header">
              <div className="voice-room-panel-icon">
                {!room.isPublic ? <Lock size={16} /> : <Headphones size={16} />}
              </div>
              <div className="voice-room-panel-text">
                <div className="voice-room-panel-title">
                  <h3>{room.name}</h3>
                  <span className={`voice-room-badge ${room.isPublic ? 'open' : 'private'}`}>
                    {room.isPublic ? 'Açık' : 'Özel'}
                  </span>
                </div>
                <p>
                  {room.description
                    ? room.description
                    : isConnected ? 'Şu an bu odadasın' : list.length > 0 ? `${list.length} kişi içeride` : 'İlk sesi sen bırak'}
                </p>
              </div>
              <div className={`voice-room-panel-count ${list.length > 0 ? 'active' : ''}`}>
                {list.length}/{room.maxParticipants}
              </div>
              {canManageThisRoom(room) && (
                <button
                  type="button"
                  className="voice-room-manage"
                  title="Oda ayarları"
                  onClick={(e) => openRoomMenu(e, room)}
                >
                  <MoreHorizontal size={16} />
                </button>
              )}
            </header>

            {list.length > 0 && (
              <ul className="voice-room-participants" onClick={(e) => e.stopPropagation()}>
                {list.map(p => {
                  const steam = steamPresences[p.identity];
                  return (
                    <li
                      key={p.identity}
                      onClick={(e) => openParticipantMenu(e, p)}
                      onContextMenu={(e) => openParticipantMenu(e, p)}
                      className={`voice-participant ${p.isSpeaking ? 'speaking' : ''}`}
                    >
                      <span className={`voice-participant-avatar ${p.isLocal ? 'local' : ''}`}>
                        <UserAvatar seed={p.identity || p.name} portrait={p.avatarId ? avatarById(p.avatarId) : undefined} />
                        {p.isMuted && <span className="voice-participant-muted"><MicOff size={8} /></span>}
                        {p.isScreenSharing && <span className="voice-participant-share"><Monitor size={8} /></span>}
                      </span>
                      <span className="voice-participant-text">
                        <span className="voice-participant-name">
                          {p.name}{p.isLocal && <em>(Sen)</em>}
                        </span>
                        {steam?.isPlaying && steam.gameName && (
                          <span className="voice-participant-game">
                            🎮 {steam.gameName}{steam.stateMessage ? ` (${steam.stateMessage})` : ''}
                          </span>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}

            <footer className="voice-room-panel-footer">
              <span className="voice-room-join">
                {isConnected ? 'Odaya dön' : isFull ? 'Oda dolu' : 'Sese katıl'}
                {!isFull && <ArrowRight size={15} className="voice-room-join-arrow" />}
              </span>
              <span className="voice-room-map">{map.name}</span>
            </footer>
            </div>
          </section>
        );
      })}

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

      <AnimatePresence>
        {roomMenu && (
          <RoomContextMenu
            room={roomMenu.room}
            type="voice"
            x={roomMenu.x}
            y={roomMenu.y}
            currentUserMember={userMember}
            currentUserEmail={session?.user?.email}
            currentUserId={session?.user?.id}
            isTowerOwner={!!isOwner}
            isSuperAdmin={isSuperAdmin}
            onJoin={() => goToRoom(roomMenu.room.id)}
            onEdit={() => setEditRoom(roomMenu.room)}
            onDelete={() => setRoomToDelete(roomMenu.room)}
            onTogglePublic={() => toggleRoomPublic(roomMenu.room)}
            onClose={() => setRoomMenu(null)}
          />
        )}
      </AnimatePresence>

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

      <ConfirmModal
        isOpen={!!roomToDelete}
        onConfirm={async () => {
          if (!roomToDelete) return;
          const id = roomToDelete.id;
          setRoomToDelete(null);
          if (activeRoomId === id) leaveRoom();
          await deleteRoom(id);
        }}
        onCancel={() => setRoomToDelete(null)}
        title="Odayı Sil"
        description={`${roomToDelete?.name || 'Bu oda'} kalıcı olarak silinecek. Emin misin?`}
        confirmText="Odayı Sil"
        variant="danger"
      />

      <AnimatePresence>
        {contextMenu && (
          <ParticipantContextMenu
            menuRef={contextMenuRef}
            x={contextMenu.x}
            y={contextMenu.y}
            participant={contextMenu.participant}
            targetMember={towerMembers.find(m => m.userId === contextMenu.participant.identity) || null}
            currentUserMember={userMember}
            currentUserEmail={session?.user?.email}
            portrait={contextMenu.participant.avatarId ? avatarById(contextMenu.participant.avatarId) : undefined}
            currentVolume={participantVolumes[contextMenu.participant.identity] ?? 100}
            steamPresence={steamPresences[contextMenu.participant.identity] || null}
            onVolumeChange={(vol) => setParticipantVolume(contextMenu.participant.identity, vol)}
            onKick={() => { kickParticipant(contextMenu.participant.identity, contextMenu.participant.roomId); setContextMenu(null); }}
            onPunish={(role, hours) => { punish(contextMenu.participant.identity, role, hours, contextMenu.participant.roomId); setContextMenu(null); }}
            onRemoveFromTower={() => { removeFromTower(contextMenu.participant.identity, contextMenu.participant.roomId); setContextMenu(null); }}
            onClose={() => setContextMenu(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
