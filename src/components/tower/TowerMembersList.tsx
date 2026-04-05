'use client';

import { useState, useEffect } from 'react';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import Link from 'next/link';
import { getRoleColor, getRoleLabel } from '@/lib/roles';
import { getInitials } from '@/lib/utils';
import { Shield, Users, User, Scroll, Gavel } from 'lucide-react';
import type { TowerRole } from '@/types';

interface TowerMembersListProps {
  towerId: string;
}

export function TowerMembersList({ towerId }: TowerMembersListProps) {
  const [members, setMembers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const q = query(collection(db, 'towerMembers'), where('towerId', '==', towerId));
    const unsub = onSnapshot(q, (snap) => {
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      setMembers(data);
      setLoading(false);
    });
    return () => unsub();
  }, [towerId]);

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', padding: 40, color: 'var(--text-muted)' }}>
        Üyeler yükleniyor...
      </div>
    );
  }

  // Gruplandırma
  const grouped = members.reduce((acc, member: any) => {
    const role: TowerRole = member.role || 'cadet';
    if (!acc[role]) acc[role] = [];
    acc[role].push(member);
    return acc;
  }, {} as Record<TowerRole, any[]>);

  // Görüntüleme sırasına göre filtrele
  const renderGroup = (roleKey: TowerRole, title: string, icon: React.ReactNode) => {
    const list = grouped[roleKey] || [];
    if (list.length === 0) return null;

    return (
      <div key={roleKey} style={{ marginBottom: 24 }}>
        <div style={{ 
          display: 'flex', 
          alignItems: 'center', 
          gap: 8, 
          paddingBottom: 8,
          borderBottom: '1px solid var(--border-subtle)',
          marginBottom: 12
        }}>
          {icon}
          <h4 style={{ 
            fontSize: '12px', 
            fontWeight: 800, 
            color: 'var(--text-muted)', 
            textTransform: 'uppercase', 
            letterSpacing: '0.1em' 
          }}>
            {title} — {list.length}
          </h4>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 12 }}>
          {list.map((member: any) => (
            <Link key={member.id} href={`/profile/${member.userId || member.id}`} style={{ textDecoration: 'none' }}>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '12px',
                borderRadius: '16px',
                background: 'var(--bg-elevated)',
                border: `1px solid ${getRoleColor(roleKey)}33`,
                transition: 'all 0.2s ease',
                cursor: 'pointer'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = 'translateY(-2px)';
                e.currentTarget.style.borderColor = getRoleColor(roleKey);
                e.currentTarget.style.boxShadow = `0 8px 20px ${getRoleColor(roleKey)}15`;
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = 'translateY(0)';
                e.currentTarget.style.borderColor = `${getRoleColor(roleKey)}33`;
                e.currentTarget.style.boxShadow = 'none';
              }}
              >
                <div style={{
                  width: 40, height: 40, borderRadius: '12px',
                  background: 'var(--bg-surface)', border: `2px solid ${getRoleColor(roleKey)}`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  color: getRoleColor(roleKey), fontWeight: 800, fontSize: 13
                }}>
                  {getInitials(member.nickname || member.displayName || member.name || member.email || '?')}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {member.nickname || member.displayName || member.name || member.email}
                  </div>
                  <div style={{ fontSize: '11px', color: getRoleColor(roleKey), fontWeight: 600, opacity: 0.9 }}>
                    {getRoleLabel(roleKey)}
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {renderGroup('founder', 'Kurucu', <Shield size={16} color={getRoleColor('founder')} />)}
      {renderGroup('commander', 'Komutanlar', <Shield size={16} color={getRoleColor('commander')} />)}
      {renderGroup('officer', 'Subaylar', <Shield size={16} color={getRoleColor('officer')} />)}
      {renderGroup('cadet', 'Cadetler (Asiller)', <Users size={16} color={getRoleColor('cadet')} />)}
      {renderGroup('sefil', 'Sefiller', <Scroll size={16} color={getRoleColor('sefil')} />)}
      {renderGroup('harbis', 'Harbişler (Cezalılar)', <Gavel size={16} color={getRoleColor('harbis')} />)}
      
      {members.length === 0 && (
         <p style={{ color: 'var(--text-muted)' }}>Bu kulede henüz kimse yok.</p>
      )}
    </div>
  );
}
