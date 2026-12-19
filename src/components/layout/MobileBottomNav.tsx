'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Compass, MessageSquare, Castle, User } from 'lucide-react';
import { useTower } from '@/providers/TowerProvider';
import { useSession, signOut } from 'next-auth/react';

export function MobileBottomNav() {
  const pathname = usePathname();
  const { activeTowerId } = useTower();
  const { data: session } = useSession();

  const navItems = [
    { 
      label: 'Keşfet', 
      href: '/lobby', 
      icon: Compass, 
      active: pathname === '/lobby' 
    },
    { 
      label: 'Mesajlar', 
      href: '/messages', 
      icon: MessageSquare, 
      active: pathname === '/messages',
      loginRequired: true
    },
    { 
      label: 'Kule', 
      href: activeTowerId ? `/tower/${activeTowerId}` : '/lobby', 
      icon: Castle, 
      active: !!activeTowerId && pathname.includes(`/tower/${activeTowerId}`) 
    },
    !session ? {
      label: 'Giriş',
      href: '/login',
      icon: User,
      active: pathname === '/login'
    } : {
      label: 'Profil',
      href: '/profile',
      icon: User,
      active: pathname === '/profile'
    },
  ].filter(item => !item.loginRequired || !!session);

  return (
    <div 
      className="show-on-mobile glass"
      style={{
        position: 'fixed',
        bottom: 16,
        left: 16,
        right: 16,
        height: 64,
        borderRadius: 20,
        zIndex: 1000,
        alignItems: 'center',
        justifyContent: 'space-around',
        padding: '0 8px',
        boxShadow: '0 8px 32px rgba(0,0,0,0.4)',
        border: '1px solid var(--border-default)',
        display: 'none', // Fallback for browsers with no CSS support
      }}
    >
      {navItems.map((item, index) => {
        const Icon = item.icon;
        const isActive = item.active;

        const content = (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
              width: 60,
              height: 50,
              borderRadius: 12,
              transition: 'all 0.2s ease',
              color: isActive ? 'var(--accent-primary)' : 'var(--text-muted)',
              background: isActive ? 'var(--accent-primary-muted)' : 'transparent',
              position: 'relative',
            }}
          >
            <Icon size={20} strokeWidth={isActive ? 2.5 : 2} />
            <span style={{ fontSize: 10, fontWeight: isActive ? 700 : 500 }}>
              {item.label}
            </span>
            {isActive && (
              <div 
                style={{
                  position: 'absolute',
                  bottom: -4,
                  width: 4,
                  height: 4,
                  borderRadius: '50%',
                  background: 'var(--accent-primary)',
                  boxShadow: '0 0 8px var(--accent-primary)',
                }}
              />
            )}
          </div>
        );

        const itemTyped = item as { href: string; label: string; icon: React.ComponentType<{ size?: number }>; onClick?: () => void };
        if (itemTyped.onClick) {
          return (
            <button 
              key={index} 
              onClick={itemTyped.onClick}
              style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
            >
              {content}
            </button>
          );
        }

        return (
          <Link key={index} href={itemTyped.href} style={{ textDecoration: 'none' }}>
            {content}
          </Link>
        );
      })}
    </div>
  );
}
