import type { Metadata } from 'next';
import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import { authOptions } from '@/lib/auth';
import { isSuper } from '@/lib/roles';
import { getSettingsOverview, loadSuperCommanders } from '@/lib/system-settings';
import { SystemSettingsConsole } from '@/components/settings/SystemSettingsConsole';

export const metadata: Metadata = { title: 'Sistem Ayarları · Ses Kulesi' };
export const dynamic = 'force-dynamic';

/**
 * /settings/livekit — Süper Komutan sistem konsolu.
 * Sunucu tarafında yetki kapısı: süper komutan listesi veritabanından yüklenir,
 * yetkisizler lobiye yönlendirilir. İlk veri sunucuda hazırlanır (yükleme anı yok).
 */
export default async function SystemSettingsPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect(`/login?callbackUrl=${encodeURIComponent('/settings/livekit')}`);

  await loadSuperCommanders();
  if (!isSuper(session.user.email)) redirect('/lobby');

  const overview = await getSettingsOverview();

  return (
    <SystemSettingsConsole
      initialOverview={overview}
      currentUserEmail={(session.user.email || '').toLowerCase()}
    />
  );
}
