'use client';

import Link from 'next/link';
import { Lock, Users, Zap, Globe, Settings, Trash2, Headphones, Mic, MicOff } from 'lucide-react';
import type { Room, RoomPresence } from '@/types';
import { useState, useEffect } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';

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
  const [presences, setPresences] = useState<RoomPresence[]>([]);

  // Real-time katılımcı listesi — odaya girmeden kimler var göster
  useEffect(() => {
    const q = query(collection(db, 'roomPresences'), where('roomId', '==', room.id));
    return onSnapshot(q, (snap) => {
      const cutoff = Date.now() - 5 * 60 * 1000;
      const active = snap.docs
        .filter((d) => {
          const lastSeen = d.data().lastSeen;
          if (!lastSeen) return false;
          const ms = lastSeen.toMillis ? lastSeen.toMillis() : Number(lastSeen);
          return ms >= cutoff;
        })
        .map((d) => d.data() as RoomPresence);
      setPresences(active);
    });
  }, [room.id]);

  const participantCount = presences.length;
  const isFull = room.maxParticipants > 0 && participantCount >= room.maxParticipants;
  const isActive = participantCount > 0;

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
        border: `1px solid ${isActive ? 'rgba(34,197,94,0.25)' : 'var(--border-subtle)'}`,
        borderRadius: 16,
        padding: '16px 20px',
        transition: 'all 0.2s ease',
        position: 'relative',
        overflow: 'hidden',
      }}
      id={`room-card-${room.id}`}
    >
      {/* Gizlilik şeridi */}
      {isPrivateRoom && (
        <div style={{
          position: 'absolute', top: 0, left: 0, right: 0,
          height: 3,
          background: 'linear-gradient(to right, #EF4444, transparent)',
          borderRadius: '16px 16px 0 0',
        }} />
      )}

      {/* Aktif oda yeşil accent şeridi */}
      {isActive && !isPrivateRoom && (
        <div style={{
          position: 'absolute', top: 0, left: 0, right: 0,
          height: 3,
          background: 'linear-gradient(to right, rgba(34,197,94,0.8), transparent)',
          borderRadius: '16px 16px 0 0',
        }} />
      )}

      {/* Header satırı */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: presences.length > 0 ? 12 : 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 }}>
          <div
            style={{
              width: 44, height: 44, borderRadius: 12,
              background: isPrivateRoom
                ? 'rgba(239,68,68,0.08)'
                : isActive
                  ? 'rgba(34,197,94,0.1)'
                  : 'var(--bg-elevated)',
              border: `1px solid ${isPrivateRoom ? 'rgba(239,68,68,0.2)' : isActive ? 'rgba(34,197,94,0.3)' : 'var(--border-subtle)'}`,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            {isPrivateRoom ? (
              <Lock size={20} color="#EF4444" />
            ) : (
              <Headphones size={20} color={isActive ? '#22c55e' : 'var(--accent-primary)'} />
            )}
          </div>

          <div style={{ minWidth: 0, flex: 1 }}>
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

        {/* Yönetim ve katılımcı sayacı */}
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
              background: isActive ? 'rgba(34,197,94,0.1)' : 'transparent',
              padding: '4px 8px', borderRadius: 8,
              color: isActive ? '#22c55e' : 'var(--text-muted)',
              fontWeight: isActive ? 700 : 400,
            }}
          >
            <div style={{
              width: 6, height: 6, borderRadius: '50%',
              background: isActive ? '#22c55e' : 'var(--text-muted)',
              boxShadow: isActive ? '0 0 6px rgba(34,197,94,0.6)' : 'none',
            }} />
            <Users size={12} />
            {participantCount}/{room.maxParticipants}
            {isFull && (
              <span style={{ fontSize: 9, fontWeight: 800, color: '#f97316', marginLeft: 2 }}>DOLU</span>
            )}
          </div>
        </div>
      </div>

      {/* ── Katılımcı önizlemesi ── */}
      {presences.length > 0 && (
        <div
          style={{
            marginTop: 4,
            paddingTop: 12,
            borderTop: '1px solid rgba(34,197,94,0.15)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {presences.slice(0, 8).map((p) => (
              <ParticipantChip key={p.id} presence={p} />
            ))}
            {presences.length > 8 && (
              <span style={{
                fontSize: 11, color: 'var(--text-muted)',
                background: 'var(--bg-elevated)',
                padding: '3px 8px', borderRadius: 20,
                border: '1px solid var(--border-subtle)',
              }}>
                +{presences.length - 8}
              </span>
            )}
          </div>
        </div>
      )}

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

// ── Küçük katılımcı chip'i ──
function ParticipantChip({ presence }: { presence: RoomPresence }) {
  const initials = presence.name
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div
      title={presence.name}
      style={{
        display: 'flex', alignItems: 'center', gap: 5,
        background: 'var(--bg-elevated)',
        border: '1px solid var(--border-subtle)',
        borderRadius: 20,
        padding: '3px 8px 3px 4px',
        fontSize: 11,
        color: 'var(--text-secondary)',
        fontWeight: 600,
        maxWidth: 130,
      }}
    >
      {/* Avatar */}
      {presence.photoURL ? (
        <img
          src={presence.photoURL}
          alt={presence.name}
          style={{
            width: 18, height: 18, borderRadius: '50%',
            objectFit: 'cover', flexShrink: 0,
          }}
        />
      ) : (
        <div style={{
          width: 18, height: 18, borderRadius: '50%',
          background: 'var(--accent-primary-muted)',
          color: 'var(--accent-primary)',
          fontSize: 8, fontWeight: 800,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          flexShrink: 0,
        }}>
          {initials}
        </div>
      )}

      {/* İsim */}
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {presence.name.split(' ')[0]}
      </span>

      {/* Mute durumu */}
      {presence.isMuted
        ? <MicOff size={9} color="#ef4444" style={{ flexShrink: 0 }} />
        : <Mic size={9} color="#22c55e" style={{ flexShrink: 0 }} />
      }
    </div>
  );
}

