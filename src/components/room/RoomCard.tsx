'use client';

import Link from 'next/link';
import { Hash, Lock, Users, Zap } from 'lucide-react';
import type { Room } from '@/types';

interface RoomCardProps {
  room: Room;
  index: number;
}

export function RoomCard({ room, index }: RoomCardProps) {
  return (
    <Link
      href={`/room/${room.id}`}
      className="card animate-fade-in-up"
      style={{
        textDecoration: 'none',
        display: 'block',
        animationDelay: `${index * 0.05}s`,
        cursor: 'pointer',
        background: 'var(--bg-surface)',
        border: '1px solid var(--border-subtle)',
        borderRadius: 16,
        padding: '16px 20px',
        transition: 'all 0.2s ease',
      }}
      id={`room-card-${room.id}`}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 }}>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            {room.isPublic ? (
              <Hash size={20} color="var(--accent-primary)" />
            ) : (
              <Lock size={20} color="var(--accent-primary)" />
            )}
          </div>

          <div style={{ minWidth: 0 }}>
            <h3
              style={{
                fontFamily: 'Outfit, sans-serif',
                fontSize: '1rem',
                fontWeight: 700,
                marginBottom: 2,
                color: 'var(--text-primary)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {room.name}
            </h3>
            {room.description && (
              <p
                style={{
                  fontSize: 12,
                  color: 'var(--text-muted)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {room.description}
              </p>
            )}
          </div>
        </div>

        {/* Katılımcı sayısı */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            fontSize: 12,
            background: room.activeParticipants > 0 ? 'rgba(34,197,94,0.1)' : 'transparent',
            padding: '4px 8px',
            borderRadius: 8,
            color: room.activeParticipants > 0 ? 'var(--color-success)' : 'var(--text-muted)',
            flexShrink: 0,
            marginLeft: 8,
          }}
        >
          <div
            style={{
              width: 6,
              height: 6,
              borderRadius: '50%',
              background: room.activeParticipants > 0 ? 'var(--color-success)' : 'var(--text-muted)',
            }}
          />
          <Users size={12} />
          {room.activeParticipants}/{room.maxParticipants}
        </div>
      </div>

      {/* Etiketler */}
      {room.tags && room.tags.length > 0 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 12 }}>
          {room.tags.slice(0, 3).map((tag) => (
            <span
              key={tag}
              style={{
                fontSize: 11,
                padding: '2px 8px',
                borderRadius: 8,
                background: 'var(--bg-elevated)',
                color: 'var(--text-secondary)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              #{tag}
            </span>
          ))}
        </div>
      )}

      {room.isQuickRoom && (
        <div
          style={{
            marginTop: 12,
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            fontSize: 11,
            color: 'var(--accent-primary)',
            fontWeight: 600
          }}
        >
          <Zap size={11} fill="var(--accent-primary)" /> Hızlı Oda
        </div>
      )}
    </Link>
  );
}
