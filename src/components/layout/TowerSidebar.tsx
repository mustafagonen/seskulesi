'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useTower } from '@/providers/TowerProvider';
import { Plus, Compass } from 'lucide-react';
import { useSession } from 'next-auth/react';
import Tooltip from '@/components/ui/Tooltip';

export function TowerSidebar() {
  const { activeTowerId, setActiveTowerId, joinedTowers, publicTowers } = useTower();
  const { data: session } = useSession();

  return (
    <div
      style={{
        width: 72,
        height: '100vh',
        background: 'var(--bg-elevated)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        padding: '12px 0',
        gap: 8,
        borderRight: '1px solid var(--border-subtle)',
        flexShrink: 0,
        zIndex: 10,
        overflowY: 'auto',
      }}
      className="tower-sidebar no-scrollbar"
    >
      <TowerNavItem
        active={activeTowerId === null}
        onClick={() => setActiveTowerId(null)}
        icon={<Compass size={26} />}
        label="Keşfet"
        color="var(--accent-primary)"
        href="/lobby"
      />

      <div style={{ width: 32, height: 2, background: 'var(--border-subtle)', margin: '4px 0', borderRadius: 1 }} />

      {(() => {
        const allVisible = [...publicTowers];
        joinedTowers.forEach(jt => {
          if (!allVisible.find(p => p.id === jt.id)) {
            allVisible.push(jt);
          }
        });

        return allVisible.map((tower) => {
          const towerId = tower.id;
          const towerName = tower.name;
          const towerColor = tower.bannerColor || 'var(--accent-primary)';
          const towerShort = tower.shortName || tower.name.substring(0, 3).toUpperCase();
          
          return (
            <TowerNavItem
              key={towerId}
              active={activeTowerId === towerId}
              onClick={() => setActiveTowerId(towerId)}
              label={towerName}
              color={towerColor}
              href={`/tower/${towerId}`}
              initials={towerShort}
            />
          );
        });
      })()}

      {session && (
        <TowerNavItem
          active={false}
          onClick={() => {}} 
          icon={<Plus size={26} />}
          label="Kule Oluştur"
          color="var(--color-success)"
          href="/lobby"
          isAction
        />
      )}
    </div>
  );
}

interface TowerNavItemProps {
  active: boolean;
  onClick: () => void;
  icon?: React.ReactNode;
  initials?: string;
  label: string;
  color: string;
  href: string;
  isAction?: boolean;
}

function TowerNavItem({ active, onClick, icon, initials, label, color, href, isAction }: TowerNavItemProps) {
  const [isHovered, setIsHovered] = useState(false);

  // Safely interpolate color with alpha for inline styles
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
            background: active ? 'var(--bg-active)' : (isHovered ? 'var(--bg-hover)' : 'var(--bg-surface)'),
            color: (active || isHovered) 
              ? 'var(--text-contrast)' 
              : (isAction ? 'var(--color-success)' : 'var(--text-secondary)'),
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
