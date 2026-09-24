'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { Lock, MessagesSquare, Leaf, Plus, ArrowRight } from 'lucide-react';
import { useTower } from '@/providers/TowerProvider';
import { useTowerData } from '@/hooks/useTowerData';
import { hasPermission } from '@/lib/roles';
import { CreateGardenModal } from '@/components/tower/CreateGardenModal';
import { KuleliWaveSilhouette } from '@/components/landing/KuleliWaveSilhouette';

export default function TowerTextRoomsPage({ params }: { params: Promise<{ towerId: string }> }) {
  const { towerId } = use(params);
  const { data: session, status } = useSession();
  const router = useRouter();
  const { setActiveTowerId, joinedTowers } = useTower();
  const { tower, gardens, userMember, loading } = useTowerData(status === 'authenticated' ? towerId : null);
  const [showCreate, setShowCreate] = useState(false);

  const isGuest = session?.user?.id?.startsWith('guest_') || (session?.user as { isGuest?: boolean } | undefined)?.isGuest;
  const isOwner = tower?.ownerId === session?.user?.id;
  const isMember = isOwner || joinedTowers.some(t => t.id === towerId);
  const hasAccess = isMember || (tower && tower.isPublic);
  const canCreate = !isGuest && isMember && hasPermission(userMember?.role || 'cadet', 'create_garden', session?.user?.email);

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace(`/login?callbackUrl=${encodeURIComponent(`/tower/${towerId}/gardens`)}`);
    }
  }, [status, towerId, router]);

  useEffect(() => {
    if (status !== 'authenticated') return;
    setActiveTowerId(towerId);
  }, [status, towerId, setActiveTowerId]);

  if (status === 'loading' || status === 'unauthenticated') return null;
  if (loading && !tower) return null;

  if (!hasAccess && !loading) {
    return (
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 40, minHeight: '60vh' }}>
        <div style={{ maxWidth: 400, width: '100%', textAlign: 'center', padding: 40, background: 'var(--bg-surface)', borderRadius: 24, border: '1px solid var(--border-subtle)' }}>
          <Lock size={40} color="#EF4444" style={{ marginBottom: 20 }} />
          <h2 style={{ fontSize: '1.5rem', fontWeight: 800 }}>Özel Topluluk</h2>
          <p style={{ color: 'var(--text-muted)', marginBottom: 24 }}>Bu kule gizli olarak ayarlanmış. Katılmak için davet almalısın.</p>
          <Link href="/lobby" className="btn btn-ghost" style={{ width: '100%' }}>Lobiye Geri Dön</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="tower-subpage">
      <KuleliWaveSilhouette color="#10B981" shadowColor="rgba(16, 185, 129, 0.25)" />
      <div className="tower-subpage-inner">
        <header className="tower-subpage-head">
          <div className="tower-subpage-head-icon" style={{ ['--tower-color' as string]: '#10B981' }}>
            <MessagesSquare size={22} />
          </div>
          <div>
            <h1>Metin Odaları</h1>
            <p>{tower?.name} · {gardens.length} iç bahçe</p>
          </div>
        </header>

        {gardens.length === 0 ? (
          <div className="voice-overview-empty animate-fade-in" style={{ ['--tabs-accent' as string]: '#10B981' }}>
            <div className="voice-overview-empty-icon"><Leaf size={40} strokeWidth={1.5} /></div>
            <h3>Henüz metin odası yok</h3>
            <p>İlk iç bahçeyi kurarak yazılı sohbeti başlat.</p>
            {canCreate && (
              <button onClick={() => setShowCreate(true)} className="btn btn-primary" style={{ borderRadius: 12 }}>
                <Plus size={16} /> İç Bahçe Kur
              </button>
            )}
          </div>
        ) : (
          <div className="garden-grid">
            {gardens.map((garden, i) => (
              <Link
                key={garden.id}
                href={`/tower/${towerId}/garden/${garden.id}`}
                className="garden-card animate-fade-in-up"
                style={{ animationDelay: `${i * 0.04}s` }}
              >
                <div className="garden-card-icon"><Leaf size={18} /></div>
                <div className="garden-card-text">
                  <h3>{garden.name}</h3>
                  <p>{garden.description || 'Bu bahçede huzur dolu sohbetler seni bekliyor.'}</p>
                  <span className="garden-card-meta">{garden.createdByName} tarafından kuruldu</span>
                </div>
                <span className="garden-card-cta">Gir <ArrowRight size={13} /></span>
              </Link>
            ))}
          </div>
        )}
      </div>

      {showCreate && session && (
        <CreateGardenModal
          onClose={() => setShowCreate(false)}
          userId={session.user?.id || session.user?.email || ''}
          userName={session.user?.name || 'Kullanıcı'}
          towerId={towerId}
        />
      )}
    </div>
  );
}
