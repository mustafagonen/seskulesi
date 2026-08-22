'use client';

import React, { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { 
  Headphones, MessageSquare, Link2, Copy, 
  Settings2, Trash2, Globe, Lock, LogIn, Edit3
} from 'lucide-react';
import { toast } from 'sonner';
import { useRouter } from 'next/navigation';
import type { Room, InnerGarden, TowerMember, TowerRole } from '@/types';
import { isSuper, canManage, hasPermission } from '@/lib/roles';

interface RoomContextMenuProps {
  room: {
    id: string;
    name: string;
    isPublic?: boolean;
    towerId?: string;
    description?: string;
    createdBy?: string;
  };
  type: 'voice' | 'garden';
  x: number;
  y: number;
  menuRef?: React.RefObject<HTMLDivElement | null>;
  currentUserMember: TowerMember | null;
  currentUserEmail?: string | null;
  currentUserId?: string | null;
  isTowerOwner: boolean;
  isSuperAdmin: boolean;
  onJoin?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  onTogglePublic?: () => void;
  onClose: () => void;
}

export function RoomContextMenu({
  room,
  type,
  x,
  y,
  menuRef,
  currentUserMember,
  currentUserEmail,
  currentUserId,
  isTowerOwner,
  isSuperAdmin,
  onJoin,
  onEdit,
  onDelete,
  onTogglePublic,
  onClose,
}: RoomContextMenuProps) {
  const router = useRouter();
  const internalRef = useRef<HTMLDivElement>(null);
  const ref = menuRef || internalRef;

  const userRole: TowerRole = currentUserMember?.role || (isTowerOwner ? 'founder' : 'cadet');
  const isCreator = currentUserId && room.createdBy === currentUserId;
  const userCanManage = isSuperAdmin || isTowerOwner || hasPermission(userRole, 'manage', currentUserEmail) || isCreator;

  // Viewport sınırlarına göre menü konumunu ayarla
  const menuWidth = 240;
  const menuHeight = 280;
  const clampedX = typeof window !== 'undefined' ? Math.min(Math.max(10, x), window.innerWidth - menuWidth - 10) : x;
  const clampedY = typeof window !== 'undefined' ? Math.min(Math.max(10, y), window.innerHeight - menuHeight - 10) : y;

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose, ref]);

  const copyRoomLink = (e: React.MouseEvent) => {
    e.stopPropagation();
    const url = type === 'voice' 
      ? `${window.location.origin}/room/${room.id}`
      : `${window.location.origin}/tower/${room.towerId}/garden/${room.id}`;
    navigator.clipboard.writeText(url);
    toast.success(`${type === 'voice' ? 'Oda' : 'Kanal'} bağlantısı kopyalandı.`);
    onClose();
  };

  const handleJoin = (e: React.MouseEvent) => {
    e.stopPropagation();
    onClose();
    if (onJoin) {
      onJoin();
    } else {
      if (type === 'voice') {
        router.push(`/room/${room.id}`);
      } else {
        router.push(`/tower/${room.towerId}/garden/${room.id}`);
      }
    }
  };

  return (
    <motion.div
      ref={ref as any}
      initial={{ opacity: 0, scale: 0.95, y: -4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95, y: -4 }}
      transition={{ duration: 0.12, ease: 'easeOut' }}
      style={{
        position: 'fixed',
        top: clampedY,
        left: clampedX,
        width: menuWidth,
        background: 'rgba(23, 23, 23, 0.96)',
        backdropFilter: 'blur(16px)',
        border: '1px solid rgba(255, 255, 255, 0.1)',
        borderRadius: 18,
        padding: '8px',
        boxShadow: '0 20px 48px rgba(0, 0, 0, 0.6)',
        zIndex: 9999,
        color: '#fff',
        userSelect: 'none',
        willChange: 'transform, opacity',
        transform: 'translateZ(0)',
      }}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Başlık & Tür */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '8px 10px 10px',
        borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
        marginBottom: 6,
      }}>
        <div style={{
          width: 34,
          height: 34,
          borderRadius: 10,
          backgroundColor: type === 'voice' ? 'var(--accent-primary-muted)' : 'rgba(16,185,129,0.15)',
          color: type === 'voice' ? 'var(--accent-primary)' : '#10B981',
          border: `1px solid ${type === 'voice' ? 'var(--accent-primary)' : '#10B981'}44`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}>
          {type === 'voice' ? <Headphones size={18} /> : <MessageSquare size={18} />}
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{
            fontSize: 13,
            fontWeight: 800,
            color: '#fff',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}>
            {room.name}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
            <span style={{ fontSize: 10, color: 'var(--text-muted)', fontWeight: 600 }}>
              {type === 'voice' ? 'Sesli Oda' : 'Metin Kanalı'}
            </span>
            {room.isPublic !== undefined && (
              room.isPublic ? (
                <span style={{ fontSize: 9, color: '#10B981', display: 'flex', alignItems: 'center', gap: 2 }}>
                  <Globe size={9} /> Açık
                </span>
              ) : (
                <span style={{ fontSize: 9, color: '#F59E0B', display: 'flex', alignItems: 'center', gap: 2 }}>
                  <Lock size={9} /> Özel
                </span>
              )
            )}
          </div>
        </div>
      </div>

      {/* Aksiyon Listesi */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {/* Odaya Katıl */}
        <button
          onClick={handleJoin}
          className="room-context-item"
          style={menuItemStyle}
        >
          {type === 'voice' ? <LogIn size={15} color="var(--accent-primary)" /> : <MessageSquare size={15} color="#10B981" />}
          <span>{type === 'voice' ? 'Odaya Bağlan' : 'Kanala Git'}</span>
        </button>

        {/* Link Kopyala */}
        <button
          onClick={copyRoomLink}
          className="room-context-item"
          style={menuItemStyle}
        >
          <Link2 size={15} color="#38BDF8" />
          <span>Bağlantıyı Kopyala</span>
        </button>

        {/* Gizliliği Değiştir (Tek Tık) */}
        {userCanManage && onTogglePublic && room.isPublic !== undefined && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onClose();
              onTogglePublic();
            }}
            className="room-context-item"
            style={menuItemStyle}
          >
            {room.isPublic ? <Lock size={15} color="#F59E0B" /> : <Globe size={15} color="#10B981" />}
            <span>{room.isPublic ? 'Özel Oda Yap' : 'Herkese Aç'}</span>
          </button>
        )}

        {/* Odayı Düzenle */}
        {userCanManage && onEdit && (
          <>
            <div style={{ height: 1, background: 'rgba(255,255,255,0.06)', margin: '4px 0' }} />
            <button
              onClick={(e) => {
                e.stopPropagation();
                onClose();
                onEdit();
              }}
              className="room-context-item"
              style={menuItemStyle}
            >
              <Edit3 size={15} color="#A78BFA" />
              <span>Odayı Düzenle</span>
            </button>
          </>
        )}

        {/* Odayı Sil */}
        {userCanManage && onDelete && (
          <>
            <div style={{ height: 1, background: 'rgba(255,255,255,0.06)', margin: '4px 0' }} />
            <button
              onClick={(e) => {
                e.stopPropagation();
                onClose();
                onDelete();
              }}
              className="room-context-item danger"
              style={{ ...menuItemStyle, color: '#EF4444' }}
            >
              <Trash2 size={15} />
              <span>{type === 'voice' ? 'Odayı Sil' : 'Kanalı Sil'}</span>
            </button>
          </>
        )}
      </div>

      <style dangerouslySetInnerHTML={{ __html: `
        .room-context-item {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 8px 10px;
          border-radius: 10px;
          background: transparent;
          border: none;
          font-size: 13px;
          font-weight: 600;
          color: rgba(255, 255, 255, 0.85);
          cursor: pointer;
          width: 100%;
          text-align: left;
          transition: background 0.15s, color 0.15s;
        }
        .room-context-item:hover {
          background: rgba(255, 255, 255, 0.08);
          color: #fff;
        }
        .room-context-item.danger:hover {
          background: rgba(239, 68, 68, 0.15);
          color: #EF4444;
        }
      `}} />
    </motion.div>
  );
}

const menuItemStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  padding: '8px 10px',
  borderRadius: 10,
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
  width: '100%',
  border: 'none',
  background: 'transparent',
};
