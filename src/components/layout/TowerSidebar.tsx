'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useTower } from '@/providers/TowerProvider';
import { Plus, Compass } from 'lucide-react';
import { useSession } from 'next-auth/react';
import Tooltip from '@/components/ui/Tooltip';
import { TowerContextMenu } from '@/components/tower/TowerContextMenu';
import { TowerManageModal } from '@/components/tower/TowerManageModal';
import { CreateRoomModal } from '@/components/room/CreateRoomModal';
import { CreateGardenModal } from '@/components/tower/CreateGardenModal';
import { AnimatePresence } from 'framer-motion';
import { isSuper } from '@/lib/roles';
import type { Tower } from '@/types';
import { useRouter } from 'next/navigation';

export function TowerSidebar() {
  const { activeTowerId, setActiveTowerId, joinedTowers, leaveTower } = useTower();
  const { data: session } = useSession();
  const router = useRouter();

  // Context menu & modal states
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; tower: Tower } | null>(null);
  const [manageTower, setManageTower] = useState<Tower | null>(null);
  const [manageTowerDefaultTab, setManageTowerDefaultTab] = useState<'members' | 'manage_members' | 'danger'>('members');
  const [createRoomTower, setCreateRoomTower] = useState<Tower | null>(null);
  const [createGardenTower, setCreateGardenTower] = useState<Tower | null>(null);

  const isSuperAdmin = isSuper(session?.user?.email);

  return (
    <div
      style={{
        width: 72,
        height: '100vh',
        background: 'var(--sidebar-tower-bg)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        padding: '12px 0',
        gap: 8,
        borderRight: '1px solid rgba(0,0,0,0.1)',
        flexShrink: 0,
        zIndex: 10,
        overflowY: 'auto',
      }}
      className="tower-sidebar no-scrollbar"
    >
      {/* Keşfet — Lobi */}
      <TowerNavItem
        active={activeTowerId === null}
        onClick={() => setActiveTowerId(null)}
        icon={<Compass size={26} />}
        label="Keşfet"
        color="var(--accent-primary)"
        href="/lobby"
      />

      {/* Sadece üye olduğun kuleler */}
      {joinedTowers.length > 0 && (
        <div style={{ width: 32, height: 2, background: 'rgba(0,0,0,0.15)', margin: '4px 0', borderRadius: 1 }} />
      )}

      {joinedTowers.map((tower) => (
        <TowerNavItem
          key={tower.id}
          active={activeTowerId === tower.id}
          onClick={() => setActiveTowerId(tower.id)}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setContextMenu({ x: e.clientX, y: e.clientY, tower });
          }}
          label={tower.name}
          color={tower.bannerColor || 'var(--accent-primary)'}
          href={`/tower/${tower.id}`}
          initials={tower.shortName || tower.name.substring(0, 3).toUpperCase()}
        />
      ))}

      {/* Kule oluştur butonu — sadece giriş yapmış kullanıcılar */}
      {session && (
        <>
          <div style={{ flex: 1 }} />
          <TowerNavItem
            active={false}
            onClick={() => {}}
            icon={<Plus size={26} />}
            label="Kule Oluştur"
            color="var(--color-success)"
            href="/lobby"
            isAction
          />
        </>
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
            onCreateRoom={() => {
              setActiveTowerId(contextMenu.tower.id);
              setCreateRoomTower(contextMenu.tower);
            }}
            onCreateGarden={() => {
              setActiveTowerId(contextMenu.tower.id);
              setCreateGardenTower(contextMenu.tower);
            }}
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

      {/* Hızlı Oda Aç Modalı */}
      {createRoomTower && session && (
        <CreateRoomModal
          onClose={() => setCreateRoomTower(null)}
          userId={session.user?.id || session.user?.email || ''}
          userName={session.user?.name || 'Kullanıcı'}
          towerId={createRoomTower.id}
          isTowerPublic={createRoomTower.isPublic}
        />
      )}

      {/* Hızlı İç Bahçe Modalı */}
      {createGardenTower && session && (
        <CreateGardenModal
          onClose={() => setCreateGardenTower(null)}
          userId={session.user?.id || session.user?.email || ''}
          userName={session.user?.name || 'Kullanıcı'}
          towerId={createGardenTower.id}
        />
      )}
    </div>
  );
}

interface TowerNavItemProps {
  active: boolean;
  onClick: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
  icon?: React.ReactNode;
  initials?: string;
  label: string;
  color: string;
  href: string;
  isAction?: boolean;
}

function TowerNavItem({ active, onClick, onContextMenu, icon, initials, label, color, href, isAction }: TowerNavItemProps) {
  const [isHovered, setIsHovered] = useState(false);

  const glowShadow = active 
    ? `0 0 12px ${color}44, inset 0 0 8px ${color}22` 
    : (isHovered ? '0 0 8px rgba(0,0,0,0.05)' : 'none');
    
  const overlayGradient = active 
    ? `radial-gradient(circle at center, ${color}22, transparent 70%)` 
    : 'none';

  return (
    <Tooltip content={label} position="right">
      <Link
        href={href}
        onClick={onClick}
        onContextMenu={onContextMenu}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        style={{
          position: 'relative',
          width: 48,
          height: 48,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          textDecoration: 'none',
          transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
        }}
      >
        <div
          style={{
            width: 48,
            height: 48,
            borderRadius: 16,
            background: active ? 'var(--sidebar-active)' : (isHovered ? 'var(--bg-hover)' : 'var(--bg-surface)'),
            color: (active || isHovered) 
              ? 'var(--text-contrast)' 
              : (isAction ? 'var(--color-success)' : 'var(--text-primary)'),
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 18,
            fontWeight: 900,
            fontFamily: 'Outfit, sans-serif',
            transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
            border: `2px solid ${active ? color : 'var(--border-default)'}`,
            boxShadow: glowShadow,
            transform: isHovered ? 'scale(1.05)' : 'scale(1)',
            overflow: 'hidden',
            zIndex: 1,
          }}
          className={active ? 'animate-glow-pulse' : ''}
        >
          {active && (
            <div style={{
              position: 'absolute',
              inset: 0,
              background: overlayGradient,
              pointerEvents: 'none'
            }} />
          )}
          <span style={{ position: 'relative', zIndex: 2 }}>
            {icon || initials}
          </span>
        </div>
      </Link>
    </Tooltip>
  );
}
