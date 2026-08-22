'use client';

import React, { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { 
  Castle, Link2, Copy, Plus, Leaf, Settings, 
  LogOut, Trash2, Shield, Globe, Lock, ExternalLink
} from 'lucide-react';
import { toast } from 'sonner';
import { useRouter } from 'next/navigation';
import type { Tower, TowerMember, TowerRole } from '@/types';
import { isSuper, canManage, hasPermission, getRoleLabel, getRoleColor } from '@/lib/roles';

interface TowerContextMenuProps {
  tower: Tower;
  x: number;
  y: number;
  menuRef?: React.RefObject<HTMLDivElement | null>;
  currentUserMember: TowerMember | null;
  currentUserEmail?: string | null;
  isOwner: boolean;
  isSuperAdmin: boolean;
  onManage?: () => void;
  onLeave?: () => void;
  onDelete?: () => void;
  onCreateRoom?: () => void;
  onCreateGarden?: () => void;
  onClose: () => void;
}

export function TowerContextMenu({
  tower,
  x,
  y,
  menuRef,
  currentUserMember,
  currentUserEmail,
  isOwner,
  isSuperAdmin,
  onManage,
  onLeave,
  onDelete,
  onCreateRoom,
  onCreateGarden,
  onClose,
}: TowerContextMenuProps) {
  const router = useRouter();
  const internalRef = useRef<HTMLDivElement>(null);
  const ref = menuRef || internalRef;

  const userRole: TowerRole = currentUserMember?.role || (isOwner ? 'founder' : 'cadet');
  const userCanManage = isSuperAdmin || isOwner || hasPermission(userRole, 'manage', currentUserEmail);
  const userCanCreate = isSuperAdmin || isOwner || hasPermission(userRole, 'create_room', currentUserEmail);

  // Viewport sınırlarına göre menü konumunu ayarla
  const menuWidth = 260;
  const menuHeight = 340;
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

  const copyTowerLink = (e: React.MouseEvent) => {
    e.stopPropagation();
    const url = `${window.location.origin}/tower/${tower.id}`;
    navigator.clipboard.writeText(url);
    toast.success('Kule bağlantısı panoya kopyalandı.');
    onClose();
  };

  const copyTowerId = (e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard.writeText(tower.uniqueId || tower.id);
    toast.success('Kule ID kopyalandı.');
    onClose();
  };

  const goToTower = (e: React.MouseEvent) => {
    e.stopPropagation();
    router.push(`/tower/${tower.id}`);
    onClose();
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
      {/* Kule Başlık Kartı */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '8px 10px 10px',
        borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
        marginBottom: 6,
      }}>
        <div style={{
          width: 38,
          height: 38,
          borderRadius: 12,
          backgroundColor: tower.bannerColor || 'var(--accent-primary)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontWeight: 900,
          fontSize: 16,
          color: '#000',
          flexShrink: 0,
          boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
        }}>
          {tower.shortName || tower.name.substring(0, 2).toUpperCase()}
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
            {tower.name}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
            <span style={{ fontSize: 10, color: 'var(--text-muted)', fontWeight: 600 }}>
              {tower.uniqueId || 'KULE'}
            </span>
            {tower.isPublic ? (
              <span style={{ fontSize: 9, color: '#10B981', display: 'flex', alignItems: 'center', gap: 2 }}>
                <Globe size={9} /> Herkese Açık
              </span>
            ) : (
              <span style={{ fontSize: 9, color: '#F59E0B', display: 'flex', alignItems: 'center', gap: 2 }}>
                <Lock size={9} /> Özel
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Aksiyon Listesi */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {/* Fuayeye Git */}
        <button
          onClick={goToTower}
          className="context-menu-item"
          style={menuItemStyle}
        >
          <Castle size={15} color="var(--accent-primary)" />
          <span>Kule Fuayesine Git</span>
        </button>

        {/* Link Kopyala */}
        <button
          onClick={copyTowerLink}
          className="context-menu-item"
          style={menuItemStyle}
        >
          <Link2 size={15} color="#38BDF8" />
          <span>Kule Bağlantısını Kopyala</span>
        </button>

        {/* ID Kopyala */}
        <button
          onClick={copyTowerId}
          className="context-menu-item"
          style={menuItemStyle}
        >
          <Copy size={15} color="#A78BFA" />
          <span>Kule ID Kopyala</span>
        </button>

        {/* Yetki Dahilinde: Oda / Kanal Açma */}
        {userCanCreate && (
          <>
            <div style={{ height: 1, background: 'rgba(255,255,255,0.06)', margin: '4px 0' }} />
            {onCreateRoom && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onClose();
                  onCreateRoom();
                }}
                className="context-menu-item"
                style={menuItemStyle}
              >
                <Plus size={15} color="#F59E0B" />
                <span>Hızlı Sesli Oda Aç</span>
              </button>
            )}

            {onCreateGarden && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onClose();
                  onCreateGarden();
                }}
                className="context-menu-item"
                style={menuItemStyle}
              >
                <Leaf size={15} color="#10B981" />
                <span>Hızlı İç Bahçe Kur</span>
              </button>
            )}
          </>
        )}

        {/* Yönetim / Ayarlar */}
        {userCanManage && onManage && (
          <>
            <div style={{ height: 1, background: 'rgba(255,255,255,0.06)', margin: '4px 0' }} />
            <button
              onClick={(e) => {
                e.stopPropagation();
                onClose();
                onManage();
              }}
              className="context-menu-item"
              style={{ ...menuItemStyle, color: 'var(--accent-primary)' }}
            >
              <Settings size={15} />
              <span>Kuleyi Yönet / Ayarlar</span>
            </button>
          </>
        )}

        {/* Kuleden Ayrıl (Sahip değilse) */}
        {!isOwner && onLeave && (
          <>
            <div style={{ height: 1, background: 'rgba(255,255,255,0.06)', margin: '4px 0' }} />
            <button
              onClick={(e) => {
                e.stopPropagation();
                onClose();
                onLeave();
              }}
              className="context-menu-item danger"
              style={{ ...menuItemStyle, color: '#EF4444' }}
            >
              <LogOut size={15} />
              <span>Kuleden Ayrıl</span>
            </button>
          </>
        )}

        {/* Kuleyi Sil (Sahip veya Super Admin ise) */}
        {(isOwner || isSuperAdmin) && onDelete && (
          <>
            <div style={{ height: 1, background: 'rgba(255,255,255,0.06)', margin: '4px 0' }} />
            <button
              onClick={(e) => {
                e.stopPropagation();
                onClose();
                onDelete();
              }}
              className="context-menu-item danger"
              style={{ ...menuItemStyle, color: '#EF4444' }}
            >
              <Trash2 size={15} />
              <span>Kuleyi Sil (Kalıcı)</span>
            </button>
          </>
        )}
      </div>

      <style dangerouslySetInnerHTML={{ __html: `
        .context-menu-item {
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
        .context-menu-item:hover {
          background: rgba(255, 255, 255, 0.08);
          color: #fff;
        }
        .context-menu-item.danger:hover {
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
