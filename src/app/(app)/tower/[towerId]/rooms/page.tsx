'use client';

import { use, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { Lock, Headphones, Users, MousePointerClick } from 'lucide-react';
import { useTower } from '@/providers/TowerProvider';
import { useTowerData } from '@/hooks/useTowerData';
import { hasPermission } from '@/lib/roles';
import { VoiceRoomsOverview } from '@/components/tower/VoiceRoomsOverview';
import { KuleliWaveSilhouette } from '@/components/landing/KuleliWaveSilhouette';

export default function TowerVoiceRoomsPage({ params }: { params: Promise<{ towerId: string }> }) {
  const { towerId } = use(params);
  const { data: session, status } = useSession();
  const router = useRouter();
  const { setActiveTowerId, joinedTowers } = useTower();
  const { tower, rooms, roomPresences, towerMembers, userMember, loading } = useTowerData(
    status === 'authenticated' ? towerId : null
  );

  const isGuest = session?.user?.id?.startsWith('guest_') || (session?.user as { isGuest?: boolean } | undefined)?.isGuest;
  const isOwner = tower?.ownerId === session?.user?.id;
  const isMember = isOwner || joinedTowers.some(t => t.id === towerId);
  const hasAccess = isMember || (tower && tower.isPublic);
  const canCreate = !isGuest && isMember && hasPermission(userMember?.role || 'cadet', 'create_room', session?.user?.email);

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace(`/login?callbackUrl=${encodeURIComponent(`/tower/${towerId}/rooms`)}`);
    }
  }, [status, towerId, router]);

  useEffect(() => {
    if (status !== 'authenticated') return;
    setActiveTowerId(towerId);
  }, [status, towerId, setActiveTowerId]);

  // Hook yalnızca canlı presence kayıtlarını döndürür
  const liveCount = roomPresences.length;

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

  const visibleRooms = isMember ? rooms : rooms.filter(r => r.isPublic);

  return (
    <div className="tower-subpage">
      <KuleliWaveSilhouette />
      <div className="tower-subpage-inner">
        <header className="tower-subpage-head">
          <div className="tower-subpage-head-icon" style={{ ['--tower-color' as string]: tower?.bannerColor || 'var(--accent-primary)' }}>
            <Headphones size={22} />
          </div>
          <div>
            <h1>Sesli Odalar</h1>
            <p>
              {tower?.name} · {visibleRooms.length} oda
              {liveCount > 0 && (
                <span className="tower-subpage-live"><Users size={12} /> {liveCount} kişi seste</span>
              )}
            </p>
          </div>
          {visibleRooms.length > 0 && (
            <span className="tower-subpage-hint">
              <MousePointerClick size={14} /> Bir odaya tıkla, anında sese katıl
            </span>
          )}
        </header>

        <VoiceRoomsOverview
          towerId={towerId}
          tower={tower}
          rooms={visibleRooms}
          roomPresences={roomPresences}
          towerMembers={towerMembers}
          userMember={userMember}
          canCreate={canCreate}
        />
      </div>
    </div>
  );
}
