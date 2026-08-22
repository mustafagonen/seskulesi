'use client';

import React, { useState, useEffect } from 'react';
import { Sidebar } from '@/components/layout/Sidebar';
import { TowerSidebar } from '@/components/layout/TowerSidebar';
import { MobileBottomNav } from '@/components/layout/MobileBottomNav';
import { MobileHeader } from '@/components/layout/MobileHeader';
import SetNicknameModal from '@/components/auth/SetNicknameModal';
import { useSession } from 'next-auth/react';
import { useTheme } from 'next-themes';
import { usePresence } from '@/hooks/usePresence';

import { AmnestyNotification } from '@/components/moderation/AmnestyNotification';

export function AppLayoutClient({ children }: { children: React.ReactNode }) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const { data: session, status } = useSession();
  const { theme, setTheme } = useTheme();

  // Presence Tracking
  usePresence();

  const hasSyncedTheme = React.useRef<string | null>(null);

  // Session bazlı tema senkronizasyonu - Sadece oturum değiştiğinde veya ilk girişte
  useEffect(() => {
    // Sadece bir kullanıcı gerçekten giriş yaptığında ve henüz bu ID için senkronize edilmediyse
    if (!session?.user?.id || hasSyncedTheme.current === session.user.id) return;

    const userTheme = (session?.user as any)?.settings?.theme;
    if (userTheme) {
      setTheme(userTheme);
      hasSyncedTheme.current = session.user.id;
    }
  }, [session?.user?.id, setTheme]);

  const isGuest = session?.user?.id?.startsWith('guest_') || (session?.user as any)?.isGuest;
  const isMissingNickname = status === 'authenticated' && !session?.user?.nickname && !isGuest;
  const isLoading = status === 'loading';

  return (
    <div className="app-layout" style={{ display: 'flex', height: '100vh', overflow: 'hidden' }}>
      {/* Moderatörler & Komutanlar için Canlı Ban Affı Bildirimleri */}
      <AmnestyNotification />

      {!isLoading && isMissingNickname && <SetNicknameModal />}
      {/* Desktop Sidebars - Hidden on mobile via CSS class in Sidebar/TowerSidebar */}
      <div className="hide-on-mobile" style={{ display: 'flex' }}>
        <TowerSidebar />
        <Sidebar />
      </div>

      {/* Mobile Drawer Overlay */}
      {isSidebarOpen && (
        <div 
          onClick={() => setIsSidebarOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.5)',
            backdropFilter: 'blur(4px)',
            zIndex: 90,
          }}
          className="show-on-mobile"
        />
      )}

      {/* Mobile Drawer Sidebar - Styled in globals.css as fixed drawer */}
      <div className={`sidebar-drawer ${isSidebarOpen ? 'open' : ''} show-on-mobile`} style={{ display: 'none' }}>
         <Sidebar />
      </div>

      <div className="main-content" style={{ flex: 1, overflow: 'hidden', position: 'relative' }}>
        <MobileHeader 
          onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)} 
          isSidebarOpen={isSidebarOpen} 
        />
        
        <div style={{ flex: 1, overflowY: 'auto', height: '100%' }}>
          {children}
        </div>
        
        <MobileBottomNav />
      </div>
    </div>
  );
}
