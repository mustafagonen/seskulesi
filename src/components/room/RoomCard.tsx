'use client';

import Link from 'next/link';
import { Lock, Users, Zap, Globe, Settings, Trash2, Headphones } from 'lucide-react';
import type { Room } from '@/types';

interface RoomCardProps {
  room: Room;
  index: number;
  isTowerMember?: boolean;
  canManage?: boolean;
  onEdit?: (room: Room) => void;
  onDelete?: (roomId: string) => void;
}

export function RoomCard({ room, index, isTowerMember = false, canManage = false, onEdit, onDelete }: RoomCardProps) {
  const isPrivateRoom = !room.isPublic;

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
        position: 'relative',
        overflow: 'hidden',
      }}
      id={`room-card-${room.id}`}
    >
      {/* Üst sol köşe: gizlilik şeridi */}
      {isPrivateRoom && (
        <div style={{
          position: 'absolute', top: 0, left: 0, right: 0,
          height: 3,
          background: 'linear-gradient(to right, #EF4444, transparent)',
          borderRadius: '16px 16px 0 0',
        }} />
      )}

      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 }}>
          <div
            style={{
              width: 44, height: 44, borderRadius: 12,
              background: isPrivateRoom ? 'rgba(239,68,68,0.08)' : 'var(--bg-elevated)',
              border: `1px solid ${isPrivateRoom ? 'rgba(239,68,68,0.2)' : 'var(--border-subtle)'}`,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            {isPrivateRoom ? (
              <Lock size={20} color="#EF4444" />
            ) : (
              <Headphones size={20} color="var(--accent-primary)" />
            )}
          </div>

          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
              <h3
                style={{
                  fontFamily: 'Outfit, sans-serif', fontSize: '1rem', fontWeight: 700,
                  color: 'var(--text-primary)',
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                }}
              >
                {room.name}
              </h3>
              {/* Gizlilik rozeti */}
              <span style={{
                flexShrink: 0,
                fontSize: 10, fontWeight: 700,
                padding: '1px 6px', borderRadius: 6,
                background: isPrivateRoom ? 'rgba(239,68,68,0.1)' : 'var(--accent-primary-muted)',
                color: isPrivateRoom ? '#EF4444' : 'var(--accent-primary)',
                border: `1px solid ${isPrivateRoom ? 'rgba(239,68,68,0.2)' : 'rgba(245,158,11,0.2)'}`,
                display: 'flex', alignItems: 'center', gap: 3,
              }}>
                {isPrivateRoom ? <><Lock size={8} /> ÖZEL</> : <><Globe size={8} /> AÇIK</>}
              </span>
            </div>
            {room.description && (
              <p
                style={{
                  fontSize: 12, color: 'var(--text-muted)',
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                }}
              >
                {room.description}
              </p>
            )}
          </div>
        </div>

        {/* Yönetim ve Katılımcılar */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8, flexShrink: 0, marginLeft: 8 }}>
          {canManage && (
            <div style={{ display: 'flex', gap: 4 }}>
              <button 
                onClick={(e) => { e.preventDefault(); onEdit?.(room); }}
                className="btn btn-icon btn-ghost"
                style={{ width: 28, height: 28, background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
                title="Odayı Düzenle"
              >
                <Settings size={14} color="var(--text-secondary)" />
              </button>
              <button 
                onClick={(e) => { e.preventDefault(); onDelete?.(room.id); }}
                className="btn btn-icon btn-ghost"
                style={{ width: 28, height: 28, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.2)' }}
                title="Odayı Sil"
              >
                <Trash2 size={14} color="#EF4444" />
              </button>
            </div>
          )}

          <div
            style={{
              display: 'flex', alignItems: 'center', gap: 4, fontSize: 12,
              background: room.activeParticipants > 0 ? 'rgba(34,197,94,0.1)' : 'transparent',
              padding: '4px 8px', borderRadius: 8,
              color: room.activeParticipants > 0 ? 'var(--color-success)' : 'var(--text-muted)',
            }}
          >
            <div style={{
              width: 6, height: 6, borderRadius: '50%',
              background: room.activeParticipants > 0 ? 'var(--color-success)' : 'var(--text-muted)',
            }} />
            <Users size={12} />
            {room.activeParticipants}/{room.maxParticipants}
          </div>
        </div>
      </div>

      {/* Etiketler */}
      {room.tags && room.tags.length > 0 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 12 }}>
          {room.tags.slice(0, 3).map((tag) => (
            <span
              key={tag}
              style={{
                fontSize: 11, padding: '2px 8px', borderRadius: 8,
                background: 'var(--bg-elevated)', color: 'var(--text-secondary)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              #{tag}
            </span>
          ))}
        </div>
      )}

      {room.isQuickRoom && (
        <div style={{
          marginTop: 12, display: 'flex', alignItems: 'center', gap: 4,
          fontSize: 11, color: 'var(--accent-primary)', fontWeight: 600
        }}>
          <Zap size={11} fill="var(--accent-primary)" /> Hızlı Oda
        </div>
      )}
    </Link>
  );
}
