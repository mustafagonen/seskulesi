'use client';

import { useState, useEffect, use } from 'react';
import { useSession } from 'next-auth/react';
import { 
  User, ShieldCheck, Hash, Mail, Calendar, Loader2,
  Terminal, Sparkles, Award, Star, History, Edit3,
  Users, Castle, Shield, Scroll, Gavel
} from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { formatTimestamp } from '@/lib/utils';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { getRoleColor, getRoleLabel } from '@/lib/roles';
import { RankBadge } from '@/components/ui/RankBadge';
import type { UserProfile } from '@/types';
import type { ReactNode } from 'react';

type PublicProfileData = Partial<UserProfile> & { name?: string | null };

export default function PublicProfilePage({ params }: { params: Promise<{ uid: string }> }) {
  const { uid } = use(params);
  const { data: session } = useSession();
  const [userData, setUserData] = useState<PublicProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    const fetchUser = async () => {
      try {
        if (!db) {
          setError(true);
          return;
        }

        const userDoc = await getDoc(doc(db, 'users', uid));
        if (userDoc.exists()) {
          setUserData(userDoc.data() as PublicProfileData);
        } else {
          setError(true);
        }
      } catch (err) {
        console.error('Error fetching user:', err);
        setError(true);
      } finally {
        setLoading(false);
      }
    };

    fetchUser();
  }, [uid]);

  const isMe = session?.user?.id === uid;

  if (loading) {
    return (
      <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-primary)' }}>
        <div style={{ textAlign: 'center' }}>
          <Loader2 className="spin" size={48} color="var(--accent-primary)" style={{ marginBottom: 16 }} />
          <p style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Kule kayıtları inceleniyor...</p>
        </div>
      </div>
    );
  }

  if (error || !userData) {
    return (
      <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-primary)', padding: 24 }}>
        <div style={{ textAlign: 'center', maxWidth: 400 }}>
          <History size={64} color="var(--text-muted)" style={{ marginBottom: 24, opacity: 0.3 }} />
          <h1 style={{ fontSize: 24, fontWeight: 900, marginBottom: 16 }}>Kullanıcı Bulunamadı</h1>
          <p style={{ color: 'var(--text-muted)', marginBottom: 32 }}>Aradığın kişi kule kayıtlarında görünmüyor. Belki de henüz rütbe almamıştır.</p>
          <Link href="/lobby" className="btn btn-primary" style={{ width: '100%' }}>Lobiye Dön</Link>
        </div>
      </div>
    );
  }

  const displayName = userData.nickname || userData.name || 'İsimsiz Savaşçı';

  return (
    <div style={{ minHeight: '100%', background: 'var(--bg-primary)', padding: '60px 24px' }}>
      <div style={{ maxWidth: 900, margin: '0 auto' }}>
        
        {/* Header Profile Section */}
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          style={{ 
            background: 'var(--bg-surface)', 
            borderRadius: 32, 
            padding: 40, 
            border: '1px solid var(--border-subtle)',
            position: 'relative',
            overflow: 'hidden',
            marginBottom: 32,
            boxShadow: 'var(--shadow-premium)'
          }}
        >
          {/* Decorative Background Elements */}
          <div style={{ 
            position: 'absolute', top: -100, right: -100, width: 300, height: 300, 
            background: 'radial-gradient(circle, var(--accent-primary-muted) 0%, transparent 70%)',
            opacity: 0.5, pointerEvents: 'none'
          }} />

          <div style={{ display: 'flex', gap: 40, alignItems: 'center', flexWrap: 'wrap', position: 'relative', zIndex: 1 }}>
            {/* Avatar */}
            <div style={{ position: 'relative' }}>
              <div style={{ 
                width: 140, height: 140, borderRadius: 48, 
                background: 'var(--bg-elevated)', 
                border: '4px solid var(--accent-primary)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 48, fontWeight: 900, color: 'var(--accent-primary)',
                boxShadow: '0 20px 40px rgba(245,158,11,0.2)',
                position: 'relative',
                overflow: 'hidden'
              }} className="animate-glow-pulse">
                {/* Scanning line animation */}
                <div style={{
                  position: 'absolute', top: '-100%', left: 0, width: '100%', height: '50%',
                  background: 'linear-gradient(to bottom, transparent, rgba(245,158,11,0.2), transparent)',
                  animation: 'scan-line 3s linear infinite'
                }} />
                <UserAvatar seed={uid || displayName} email={userData.email} size={140} />
              </div>
              <div style={{ 
                position: 'absolute', bottom: -10, right: -10, 
                background: 'var(--accent-primary)', color: 'black', 
                padding: '8px 16px', borderRadius: 14, fontWeight: 900, fontSize: 13,
                boxShadow: '0 8px 16px rgba(0,0,0,0.2)', display: 'flex', alignItems: 'center', gap: 6
              }}>
                <Award size={14} /> LEVEL 1
              </div>
            </div>

            {/* Name and Basic Info */}
            <div style={{ flex: 1, minWidth: 280 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 8 }}>
                <h1 style={{ fontSize: 40, fontWeight: 900, letterSpacing: '-0.02em' }}>{displayName}</h1>
                <div style={{ 
                  background: 'rgba(16,185,129,0.1)', color: '#10B981', 
                  padding: '4px 12px', borderRadius: 8, fontSize: 12, fontWeight: 800,
                  display: 'flex', alignItems: 'center', gap: 6
                }}>
                  <div style={{ width: 6, height: 6, borderRadius: '50%', background: '#10B981' }} /> AKTİF
                </div>
              </div>
              
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, color: 'var(--text-muted)', fontSize: 15 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Terminal size={16} /> @{displayName.toLowerCase().replace(/\s+/g, '')}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Calendar size={16} /> Kayıt: {userData.createdAt?.toDate ? formatTimestamp(userData.createdAt.toDate()) : 'Bilinmiyor'}
                </div>
              </div>

              {isMe && (
                <Link 
                  href="/profile" 
                  className="btn btn-primary" 
                  style={{ marginTop: 24, gap: 10, padding: '12px 24px' }}
                >
                  <Edit3 size={18} /> Profili Düzenle
                </Link>
              )}
            </div>
          </div>
        </motion.div>

        {/* Stats and Achievements Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 24 }}>
          {/* Identity Card */}
          <motion.div 
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.1 }}
            className="glass" 
            style={{ padding: 32, borderRadius: 24, background: 'var(--bg-surface)' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
              <ShieldCheck size={24} color="var(--accent-primary)" />
              <h3 style={{ fontSize: 18, fontWeight: 800 }}>Kule Kimliği</h3>
            </div>
            
            <div style={{ display: 'grid', gap: 20 }}>
              <div style={{ background: 'var(--bg-secondary)', padding: '16px 20px', borderRadius: 16, border: '1px solid var(--border-subtle)' }}>
                <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 8, letterSpacing: 1 }}>Benzersiz ID</div>
                <div style={{ fontSize: 16, fontWeight: 700, fontFamily: 'monospace', color: 'var(--accent-primary)' }}>{userData.uniqueId || 'KAYITSIZ'}</div>
              </div>
              
              <div style={{ background: 'var(--bg-secondary)', padding: '16px 20px', borderRadius: 16, border: '1px solid var(--border-subtle)' }}>
                <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 8, letterSpacing: 1 }}>Temel Rütbe</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div style={{ width: 8, height: 8, borderRadius: '50%', background: getRoleColor('cadet', userData.email) }} />
                  <span style={{ fontSize: 16, fontWeight: 700 }}>{getRoleLabel('cadet', userData.email)}</span>
                </div>
              </div>

              <div>
                <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 8, letterSpacing: 1 }}>Seviye</div>
                <RankBadge userId={uid} email={userData.email} variant="card" />
              </div>
            </div>
          </motion.div>

          {/* Activity / Achievement Status */}
          <motion.div 
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.2 }}
            className="glass" 
            style={{ padding: 32, borderRadius: 24, background: 'var(--bg-surface)' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
              <Sparkles size={24} color="var(--accent-primary)" />
              <h3 style={{ fontSize: 18, fontWeight: 800 }}>Başarılar</h3>
            </div>
            
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              <AchievementBadge icon={<Star size={16} />} label="İlk Adım" active />
              <AchievementBadge icon={<Users size={16} />} label="Sosyal" />
              <AchievementBadge icon={<Castle size={16} />} label="Kuleli" />
            </div>
            
            <p style={{ marginTop: 24, fontSize: 14, color: 'var(--text-muted)', lineHeight: '1.6' }}>
               Bu kullanıcının detaylı aktivite dökümü yakında Kule Arşivleri&apos;ne eklenecektir.
            </p>
          </motion.div>
        </div>

      </div>
    </div>
  );
}

function AchievementBadge({ icon, label, active = false }: { icon: ReactNode; label: string; active?: boolean }) {
  return (
    <div style={{ 
      display: 'flex', 
      alignItems: 'center', 
      gap: 8, 
      padding: '10px 16px', 
      borderRadius: 12,
      background: active ? 'rgba(245,158,11,0.1)' : 'rgba(255,255,255,0.02)',
      border: active ? '1px solid var(--accent-primary-muted)' : '1px solid var(--border-subtle)',
      color: active ? 'var(--accent-primary)' : 'var(--text-muted)',
      fontSize: 13,
      fontWeight: 700,
      opacity: active ? 1 : 0.5
    }}>
      {icon} {label}
    </div>
  );
}
