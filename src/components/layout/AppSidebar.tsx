'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { AnimatePresence } from 'framer-motion';
import { Compass, Castle, Headphones, MessagesSquare, Mail, ChevronRight, SlidersHorizontal } from 'lucide-react';
import { useTower } from '@/providers/TowerProvider';
import { useVoiceGlobal } from '@/providers/VoiceProvider';
import { useLoading } from '@/providers/LoadingProvider';
import { useTowerData } from '@/hooks/useTowerData';
import { ConfirmLeaveModal } from '@/components/room/ConfirmLeaveModal';
import { isSuper } from '@/lib/roles';
import { Logo } from '@/components/ui/Logo';
import Tooltip from '@/components/ui/Tooltip';
import { TowerContextMenu } from '@/components/tower/TowerContextMenu';
import { TowerManageModal } from '@/components/tower/TowerManageModal';
import { CreateRoomModal } from '@/components/room/CreateRoomModal';
import { CreateGardenModal } from '@/components/tower/CreateGardenModal';
import { UserPanel } from '@/components/layout/UserPanel';
import { OkeyPlusRailButton } from '@/components/games/OkeyPlusRailButton';
import type { Tower } from '@/types';

interface AppSidebarProps {
  /** rail: masaüstü ikon menüsü · drawer: mobil çekmece (etiketli liste) */
  variant?: 'rail' | 'drawer';
  /** Bir bağlantıya tıklandığında (mobil çekmeceyi kapatmak için) */
  onNavigate?: () => void;
}

export function AppSidebar({ variant = 'rail', onNavigate }: AppSidebarProps) {
  const { data: session } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const { activeTowerId, setActiveTowerId, joinedTowers, leaveTower } = useTower();
  const { activeRoomId, leaveRoom } = useVoiceGlobal();
  const { showLoading } = useLoading();
  const { tower, roomPresences, userMember } = useTowerData(activeTowerId);

  // Sesli odadayken Keşfet'e geçiş: önce odadan çıkış onayı
  const [confirmExplore, setConfirmExplore] = useState(false);

  const handleExploreClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!activeRoomId || pathname === '/lobby') { onNavigate?.(); return; }
    e.preventDefault();
    setConfirmExplore(true);
  };

  const confirmExploreLeave = () => {
    setConfirmExplore(false);
    showLoading('Odadan Ayrılıyor...', { hideOnRouteChange: true });
    leaveRoom();
    onNavigate?.();
    router.push('/lobby');
  };

  // Kule sağ tık menüsü ve modallar
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; tower: Tower } | null>(null);
  const [manageTower, setManageTower] = useState<Tower | null>(null);
  const [manageTab, setManageTab] = useState<'members' | 'manage_members' | 'danger'>('members');
  const [showCreateRoom, setShowCreateRoom] = useState(false);
  const [showCreateGarden, setShowCreateGarden] = useState(false);

  const isSuperAdmin = isSuper(session?.user?.email);

  // Kulede o an seste olan kişi sayısı (rozet için) — hook zaten canlı kayıtları süzer
  const liveVoiceCount = roomPresences.length;

  const towerBase = activeTowerId ? `/tower/${activeTowerId}` : null;
  const isLobby = pathname === '/lobby';
  const isFoyer = !!towerBase && pathname === towerBase;
  const isVoice = !!towerBase && (pathname === `${towerBase}/rooms` || pathname.startsWith('/room/'));
  const isText = !!towerBase && (pathname === `${towerBase}/gardens` || pathname.startsWith(`${towerBase}/garden/`));
  const isMessages = pathname.startsWith('/messages');

  const towerColor = tower?.bannerColor || 'var(--accent-primary)';
  const towerInitials = tower ? (tower.shortName || tower.name).substring(0, 3).toUpperCase() : '';

  const openTowerMenu = (e: React.MouseEvent) => {
    if (!tower) return;
    e.preventDefault();
    e.stopPropagation();
    setContextMenu({ x: e.clientX, y: e.clientY, tower });
  };

  const isDrawer = variant === 'drawer';

  const items = (
    <>
      {/* Keşfet — Lobi */}
      <RailItem
        variant={variant}
        href="/lobby"
        icon={<Compass size={isDrawer ? 18 : 22} strokeWidth={2.2} />}
        label="Keşfet"
        active={isLobby}
        onClick={handleExploreClick}
      />

      {/* Mobil çekmecede: üye olunan kuleler arası hızlı geçiş */}
      {isDrawer && joinedTowers.length > 0 && (
        <div className="drawer-tower-strip">
          <span className="drawer-section-title">Kulelerim</span>
          <div className="drawer-tower-list no-scrollbar">
            {joinedTowers.map(t => {
              const active = t.id === activeTowerId;
              const color = t.bannerColor || 'var(--accent-primary)';
              return (
                <Link
                  key={t.id}
                  href={`/tower/${t.id}/rooms`}
                  onClick={() => { setActiveTowerId(t.id); onNavigate?.(); }}
                  className={`drawer-tower-chip ${active ? 'active' : ''}`}
                  style={{ ['--tower-color' as string]: color }}
                  title={t.name}
                >
                  {(t.shortName || t.name).substring(0, 3).toUpperCase()}
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* Belli belirsiz ayraç + aktif kule */}
      {activeTowerId && (
        <>
          <div className="rail-splitter" />

          <Tooltip content={tower?.name || 'Kule'} position="right" style={isDrawer ? { width: '100%' } : undefined}>
            <Link
              href={towerBase!}
              onClick={onNavigate}
              onContextMenu={openTowerMenu}
              className={`rail-tower ${isDrawer ? 'drawer' : ''}`}
              style={{ ['--tower-color' as string]: towerColor }}
            >
              <span className={`rail-tower-avatar ${activeRoomId ? 'live' : ''}`}>
                {tower ? towerInitials : <Castle size={20} />}
              </span>
              <span className="rail-tower-name">{tower?.name || 'Yükleniyor…'}</span>
              {isDrawer && <ChevronRight size={16} style={{ marginLeft: 'auto', opacity: 0.5 }} />}
            </Link>
          </Tooltip>

          {/* Kuleye ait menüler */}
          <RailItem
            variant={variant}
            href={towerBase!}
            icon={<Castle size={isDrawer ? 18 : 20} strokeWidth={2.2} />}
            label="Fuaye"
            active={isFoyer}
            onClick={onNavigate}
            sub
          />
          <RailItem
            variant={variant}
            href={`${towerBase}/rooms`}
            icon={<Headphones size={isDrawer ? 18 : 20} strokeWidth={2.2} />}
            label="Sesli Odalar"
            active={isVoice}
            onClick={onNavigate}
            badge={liveVoiceCount > 0 ? liveVoiceCount : undefined}
            live={!!activeRoomId}
            sub
          />
          <RailItem
            variant={variant}
            href={`${towerBase}/gardens`}
            icon={<MessagesSquare size={isDrawer ? 18 : 20} strokeWidth={2.2} />}
            label="Metin Odaları"
            active={isText}
            onClick={onNavigate}
            sub
          />
        </>
      )}

      {activeRoomId && (
        <>
          <div className="rail-splitter" />
          <OkeyPlusRailButton variant={variant} onNavigate={onNavigate} />
        </>
      )}

      <div style={{ flex: 1 }} />

      {session && (
        <RailItem
          variant={variant}
          href="/messages"
          icon={<Mail size={isDrawer ? 18 : 20} strokeWidth={2.2} />}
          label="Mesajlar"
          active={isMessages}
          onClick={onNavigate}
        />
      )}
      {isSuperAdmin && (
        <RailItem
          variant={variant}
          href="/settings/livekit"
          icon={<SlidersHorizontal size={isDrawer ? 18 : 20} strokeWidth={2.2} />}
          label="Sistem Ayarları"
          active={pathname.startsWith('/settings')}
          onClick={onNavigate}
        />
      )}
    </>
  );

  return (
    <>
      {isDrawer ? (
        <aside className="app-drawer">
          <div className="app-drawer-header">
            <Link href="/" onClick={onNavigate}><Logo size="sm" /></Link>
          </div>
          <nav className="app-drawer-nav">{items}</nav>
          <div className="app-drawer-footer">
            <UserPanel layout="stack" />
          </div>
        </aside>
      ) : (
        <aside className="app-rail no-scrollbar">
          <nav className="app-rail-nav">
            {items}
            {/* Menünün en altı: kimlik, durum, (odadayken) ses kontrolleri, ayarlar, tema */}
            <UserPanel layout="rail" />
          </nav>
        </aside>
      )}

      {/* Sesli odadayken Keşfet'e geçiş onayı */}
      <AnimatePresence>
        {confirmExplore && (
          <ConfirmLeaveModal
            title="Topluluk Değiştirilecek"
            description="Şu an bir sesli odadasınız. Keşfet'e geçmek için odadan çıkış yapılacak. Emin misiniz?"
            onConfirm={confirmExploreLeave}
            onCancel={() => setConfirmExplore(false)}
          />
        )}
      </AnimatePresence>

      {/* Kule sağ tık menüsü */}
      <AnimatePresence>
        {contextMenu && (
          <TowerContextMenu
            tower={contextMenu.tower}
            x={contextMenu.x}
            y={contextMenu.y}
            currentUserMember={userMember}
            currentUserEmail={session?.user?.email}
            isOwner={contextMenu.tower.ownerId === session?.user?.id}
            isSuperAdmin={isSuperAdmin}
            onManage={() => { setManageTab('members'); setManageTower(contextMenu.tower); }}
            onLeave={() => leaveTower(contextMenu.tower.id)}
            onDelete={() => { setManageTab('danger'); setManageTower(contextMenu.tower); }}
            onCreateRoom={() => setShowCreateRoom(true)}
            onCreateGarden={() => setShowCreateGarden(true)}
            onClose={() => setContextMenu(null)}
          />
        )}
      </AnimatePresence>

      {manageTower && (
        <TowerManageModal
          tower={manageTower}
          userId={session?.user?.id || ''}
          isOwner={manageTower.ownerId === session?.user?.id || isSuperAdmin}
          defaultTab={manageTab}
          onClose={() => { setManageTower(null); setManageTab('members'); }}
          onLeave={() => { leaveTower(manageTower.id); setManageTower(null); }}
          onDelete={() => { leaveTower(manageTower.id); setManageTower(null); router.push('/lobby'); }}
        />
      )}

      {showCreateRoom && session && activeTowerId && (
        <CreateRoomModal
          onClose={() => setShowCreateRoom(false)}
          userId={session.user?.id || session.user?.email || ''}
          userName={session.user?.name || 'Kullanıcı'}
          towerId={activeTowerId}
          isTowerPublic={tower?.isPublic ?? true}
        />
      )}

      {showCreateGarden && session && activeTowerId && (
        <CreateGardenModal
          onClose={() => setShowCreateGarden(false)}
          userId={session.user?.id || session.user?.email || ''}
          userName={session.user?.name || 'Kullanıcı'}
          towerId={activeTowerId}
        />
      )}
    </>
  );
}

interface RailItemProps {
  variant: 'rail' | 'drawer';
  href: string;
  icon: React.ReactNode;
  label: string;
  active: boolean;
  onClick?: (e: React.MouseEvent<HTMLAnchorElement>) => void;
  badge?: number;
  live?: boolean;
  /** Kuleye bağlı alt menü öğesi (daha kompakt) */
  sub?: boolean;
}

function RailItem({ variant, href, icon, label, active, onClick, badge, live, sub }: RailItemProps) {
  return (
    <Link
      href={href}
      onClick={onClick}
      className={`rail-item ${variant} ${active ? 'active' : ''} ${sub ? 'sub' : ''}`}
      aria-current={active ? 'page' : undefined}
    >
      <span className="rail-item-icon">
        {icon}
        {badge !== undefined && <span className="rail-badge">{badge > 99 ? '99+' : badge}</span>}
        {live && badge === undefined && <span className="rail-live-dot" />}
      </span>
      <span className="rail-item-label">{label}</span>
    </Link>
  );
}
