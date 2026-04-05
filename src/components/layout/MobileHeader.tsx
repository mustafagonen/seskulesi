'use client';

import React from 'react';
import { Menu, X, ChevronLeft, LayoutDashboard } from 'lucide-react';
import { useTower } from '@/providers/TowerProvider';
import { usePathname, useRouter } from 'next/navigation';
import { Logo } from '@/components/ui/Logo';

interface MobileHeaderProps {
  onToggleSidebar: () => void;
  isSidebarOpen: boolean;
}

export function MobileHeader({ onToggleSidebar, isSidebarOpen }: MobileHeaderProps) {
  const { activeTowerId } = useTower();
  const pathname = usePathname();
  const router = useRouter();

  const isRoomPage = pathname.includes('/room/');
  const isTowerPage = pathname.includes('/tower/');

  return (
    <header
      className="show-on-mobile glass"
      style={{
        height: 56,
        padding: '0 16px',
        alignItems: 'center',
        justifyContent: 'space-between',
        borderBottom: '1px solid var(--border-subtle)',
        position: 'sticky',
        top: 0,
        zIndex: 50,
        display: 'none', // Fallback
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        {isRoomPage ? (
          <button 
            onClick={() => router.back()}
            className="btn btn-icon btn-ghost"
            style={{ width: 36, height: 36, borderRadius: 10 }}
          >
            <ChevronLeft size={20} />
          </button>
        ) : (
          <button 
            onClick={onToggleSidebar}
            className="btn btn-icon btn-primary"
            style={{ 
              width: 40, 
              height: 40, 
              borderRadius: 12,
              background: isSidebarOpen ? 'var(--bg-hover)' : 'var(--accent-primary)',
              color: isSidebarOpen ? 'var(--text-primary)' : '#000',
              border: isSidebarOpen ? '1px solid var(--border-default)' : 'none',
              boxShadow: isSidebarOpen ? 'none' : '0 4px 12px var(--accent-primary-glow)',
            }}
          >
            {isSidebarOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        )}
        
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <span style={{ fontSize: 13, fontWeight: 800, fontFamily: 'Outfit, sans-serif', color: 'var(--accent-primary)', textTransform: 'uppercase', letterSpacing: '0.05em', lineHeight: 1 }}>
            {isRoomPage ? 'Oda Canlı' : (isTowerPage ? 'Kule' : 'Ses Kulesi')}
          </span>
          <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>
            {isRoomPage ? 'Sohbet Başladı' : 'Mobil Erişim'}
          </span>
        </div>
      </div>

      <Logo size="sm" />
    </header>
  );
}
