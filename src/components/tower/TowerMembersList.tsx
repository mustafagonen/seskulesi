'use client';

import { useState, useEffect } from 'react';
import { collection, query, where, onSnapshot, doc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import Link from 'next/link';
import { getRoleColor, getRoleLabel, isRootCommander, isSuper } from '@/lib/roles';
import { CommanderEmblem } from '@/components/ui/RankBadge';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { RankBadge } from '@/components/ui/RankBadge';
import { Shield, Users, User, Scroll, Gavel } from 'lucide-react';
import type { TowerRole, TowerMember } from '@/types';

interface TowerMembersListProps {
  towerId: string;
}

type MemberRecord = TowerMember & {
  id: string;
  email?: string;
  name?: string;
  nickname?: string;
};

export function TowerMembersList({ towerId }: TowerMembersListProps) {
  const [members, setMembers] = useState<MemberRecord[]>([]);
  const [loading, setLoading] = useState(!db);

  useEffect(() => {
    if (!db) {
      return;
    }
    const firestore = db;
    const q = query(collection(firestore, 'towerMembers'), where('towerId', '==', towerId));
    const unsub = onSnapshot(q, (snap) => {
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() } as MemberRecord));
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
  const grouped = members.reduce((acc, member: MemberRecord) => {
    let role: TowerRole | 'root' = member.role || 'cadet';
    
    // Email bazlı General kontrolü; sitenin sahibi ayrı, en üstte (Başkomutan)
    if (isRootCommander(member.email)) {
      role = 'root';
    } else if (isSuper(member.email)) {
      role = 'general';
    }

    if (!acc[role]) acc[role] = [];
    acc[role].push(member);
    return acc;
  }, {} as Record<TowerRole | 'root', MemberRecord[]>);

  // Görüntüleme sırasına göre filtrele
  const renderGroup = (roleKey: TowerRole | 'root', title: string, icon: React.ReactNode) => {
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
          {roleKey === 'general' && (
            <div style={{
              marginLeft: 'auto',
              padding: '2px 8px',
              borderRadius: '6px',
              background: 'rgba(34, 211, 238, 0.1)',
              border: '1px solid rgba(34, 211, 238, 0.3)',
              color: '#22D3EE',
              fontSize: '10px',
              fontWeight: 800,
              textTransform: 'uppercase'
            }}>Global Admin</div>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 12 }}>
          {list.map((member: MemberRecord) => (
            <MemberItem key={member.id} member={member} roleKey={roleKey === 'root' ? 'general' : roleKey} />
          ))}
        </div>
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {renderGroup('root', 'Başkomutan', <CommanderEmblem size={18} />)}
      {renderGroup('general', 'General', <Shield size={16} color={getRoleColor('general')} />)}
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

function MemberItem({ member, roleKey }: { member: MemberRecord, roleKey: TowerRole }) {
    const [status, setStatus] = useState<string>('offline');
    const userId = member.userId || member.id;

    useEffect(() => {
        if (!db || !userId) return;
        const unsub = onSnapshot(doc(db, 'users', userId), (snap) => {
            if (snap.exists()) {
                const userData = snap.data();
                const currentStatus = userData.status || 'offline';
                const lastSeen = userData.lastSeen?.toDate?.() || new Date(0);
                const now = new Date();
                
                // Eğer status spy değilse ve son görülme 2 dakikadan fazlaysa offline say
                const isRecentlyActive = (now.getTime() - lastSeen.getTime()) < 3 * 60 * 1000;
                
                if (currentStatus === 'spy') {
                    setStatus('spy');
                } else if (!isRecentlyActive) {
                    setStatus('offline');
                } else {
                    setStatus(currentStatus);
                }
            }
        });
        return () => unsub();
    }, [userId]);

    const getStatusColor = () => {
        switch(status) {
            case 'online': return '#10B981';
            case 'away': return '#F59E0B';
            case 'spy': return '#8B5CF6';
            default: return '#6B7280';
        }
    };

    const getStatusLabel = () => {
        switch(status) {
            case 'online': return 'Çevrimiçi';
            case 'away': return 'Uzakta';
            case 'spy': return 'Casus (Lurker)';
            default: return 'Çevrimdışı';
        }
    };

    return (
        <Link href={`/profile/${userId}`} style={{ textDecoration: 'none' }}>
            <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '12px',
                borderRadius: '16px',
                background: 'var(--bg-elevated)',
                border: `1px solid ${getRoleColor(roleKey, member.email)}33`,
                transition: 'all 0.2s ease',
                cursor: 'pointer',
                position: 'relative'
            }}
            onMouseEnter={(e) => {
                e.currentTarget.style.transform = 'translateY(-2px)';
                e.currentTarget.style.borderColor = getRoleColor(roleKey, member.email);
                e.currentTarget.style.boxShadow = `0 8px 20px ${getRoleColor(roleKey, member.email)}15`;
            }}
            onMouseLeave={(e) => {
                e.currentTarget.style.transform = 'translateY(0)';
                e.currentTarget.style.borderColor = `${getRoleColor(roleKey, member.email)}33`;
                e.currentTarget.style.boxShadow = 'none';
            }}
            >
                <div style={{ position: 'relative' }}>
                    <div style={{
                        width: 40, height: 40, borderRadius: '12px', overflow: 'hidden',
                        border: `2px solid ${getRoleColor(roleKey, member.email)}`,
                        display: 'flex',
                    }}>
                        <UserAvatar seed={member.userId || member.email || member.nickname || '?'} email={member.email} size={40} />
                    </div>
                    {/* Status Dot */}
                    <div 
                        title={getStatusLabel()}
                        style={{
                            position: 'absolute',
                            bottom: -2,
                            right: -2,
                            width: 12,
                            height: 12,
                            borderRadius: '50%',
                            background: getStatusColor(),
                            border: '2px solid var(--bg-elevated)',
                            boxShadow: `0 0 8px ${getStatusColor()}66`
                        }} 
                    />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {member.nickname || member.displayName || member.name || member.email}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: '11px', color: getRoleColor(member.role || 'cadet', member.email), fontWeight: 600 }}>
                        <span style={{ opacity: 0.9 }}>{getRoleLabel(member.role || 'cadet', member.email)}</span>
                        <RankBadge userId={userId} email={member.email} variant="pill" />
                    </div>
                </div>
                {status === 'spy' && (
                    <div style={{ opacity: 0.6 }} title="Casus Modu">
                        <User size={12} color="#8B5CF6" />
                    </div>
                )}
            </div>
        </Link>
    );
}
