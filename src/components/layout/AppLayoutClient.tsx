'use client';

import React, { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { AppSidebar } from '@/components/layout/AppSidebar';
import { MobileBottomNav } from '@/components/layout/MobileBottomNav';
import { MobileHeader } from '@/components/layout/MobileHeader';
import { RoomTabsStrip } from '@/components/tower/RoomTabsStrip';
import { GameLookSwitch } from '@/components/room/GameLookSwitch';
import { RoomTopBarTools } from '@/components/room/RoomTopBarTools';
import { RoomChatProvider } from '@/providers/RoomChatProvider';
import { RoomGameProvider } from '@/providers/RoomGameProvider';
import { OkeyPlusProvider } from '@/providers/OkeyPlusProvider';
import SetNicknameModal from '@/components/auth/SetNicknameModal';
import { useSession } from 'next-auth/react';
import { useTheme } from 'next-themes';
import { usePresence } from '@/hooks/usePresence';
import { useTower } from '@/providers/TowerProvider';

import { AmnestyNotification } from '@/components/moderation/AmnestyNotification';

export function AppLayoutClient({ children }: { children: React.ReactNode }) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const { data: session, status } = useSession();
  const { setTheme } = useTheme();
  const pathname = usePathname();

  // Presence Tracking
  usePresence();

  const hasSyncedTheme = React.useRef<string | null>(null);

  // Session bazlı tema senkronizasyonu - Sadece oturum değiştiğinde veya ilk girişte
  useEffect(() => {
    // Sadece bir kullanıcı gerçekten giriş yaptığında ve henüz bu ID için senkronize edilmediyse
    if (!session?.user?.id || hasSyncedTheme.current === session.user.id) return;

    const userTheme = (session?.user as { settings?: { theme?: string } } | undefined)?.settings?.theme;
    if (userTheme) {
      setTheme(userTheme);
      hasSyncedTheme.current = session.user.id;
    }
  }, [session?.user?.id, setTheme]);

  const isGuest = session?.user?.id?.startsWith('guest_') || (session?.user as { isGuest?: boolean } | undefined)?.isGuest;
  const isMissingNickname = status === 'authenticated' && !session?.user?.nickname && !isGuest;
  const isLoading = status === 'loading';

  return (
    <RoomChatProvider>
    <RoomGameProvider>
    <OkeyPlusProvider>
    <div className="app-layout" style={{ display: 'flex', height: '100vh', overflow: 'hidden' }}>
      {/* Moderatörler & Komutanlar için Canlı Ban Affı Bildirimleri */}
      <AmnestyNotification />

      {!isLoading && isMissingNickname && <SetNicknameModal />}

      {/* Masaüstü: tek katmanlı ikon menüsü */}
      <div className="hide-on-mobile" style={{ display: 'flex' }}>
        <AppSidebar variant="rail" />
      </div>

      {/* Mobile Drawer Overlay */}
      {isSidebarOpen && (
        <div
          onClick={() => setIsSidebarOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.55)',
            zIndex: 1001, // Alt gezinme çubuğunu da örtsün, çekmecenin altında kalsın
          }}
          className="show-on-mobile"
        />
      )}

      {/* Mobile Drawer Sidebar - Styled in globals.css as fixed drawer */}
      <div className={`sidebar-drawer ${isSidebarOpen ? 'open' : ''} show-on-mobile`} style={{ display: 'none' }}>
        <AppSidebar variant="drawer" onNavigate={() => setIsSidebarOpen(false)} />
      </div>

      <div className="main-content" style={{ flex: 1, overflow: 'hidden', position: 'relative' }}>
        <MobileHeader
          onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
          isSidebarOpen={isSidebarOpen}
        />

        {/* Sesli / metin odaları sekme şeridi (yalnızca ilgili sayfalarda) */}
        <RoomTabsHost pathname={pathname} />

        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', position: 'relative' }}>
          {children}
        </div>

        <MobileBottomNav />
      </div>
    </div>
    </OkeyPlusProvider>
    </RoomGameProvider>
    </RoomChatProvider>
  );
}

/**
 * Yola bakarak hangi sekme şeridinin gösterileceğine karar verir:
 *  - /tower/:id/rooms ve /room/:roomId  → sesli odalar
 *  - /tower/:id/gardens ve /tower/:id/garden/:gid → metin odaları
 */
function RoomTabsHost({ pathname }: { pathname: string }) {
  const { activeTowerId } = useTower();
  if (!activeTowerId) return null;

  const towerBase = `/tower/${activeTowerId}`;

  const roomMatch = pathname.match(/^\/room\/([^/]+)/);
  if (roomMatch) {
    // Oda sayfası: tek üst bar — sekmeler + (sağda) oyun kartı, katılımcı, paylaş, sohbet
    return (
      <RoomTabsStrip
        towerId={activeTowerId}
        mode="voice"
        activeId={roomMatch[1]}
        rightSlot={<RoomTopBarTools roomId={roomMatch[1]} />}
      />
    );
  }
  if (pathname === `${towerBase}/rooms`) {
    return <RoomTabsStrip towerId={activeTowerId} mode="voice" rightSlot={<GameLookSwitch />} />;
  }

  const gardenPrefix = `${towerBase}/garden/`;
  if (pathname.startsWith(gardenPrefix)) {
    const gardenId = pathname.slice(gardenPrefix.length).split('/')[0];
    return <RoomTabsStrip towerId={activeTowerId} mode="text" activeId={gardenId} />;
  }
  if (pathname === `${towerBase}/gardens`) {
    return <RoomTabsStrip towerId={activeTowerId} mode="text" />;
  }

  return null;
}
