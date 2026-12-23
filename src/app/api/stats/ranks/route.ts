import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getRanks } from '@/lib/voice-time';

export const dynamic = 'force-dynamic';

/** Seviye rozetleri için herkesin sesli oda süresi (saat) ve kök hesabın kimlikleri. */
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: 'Oturum gerekli.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }
  try {
    const payload = await getRanks();
    return NextResponse.json(payload, { headers: { 'Cache-Control': 'private, max-age=120' } });
  } catch (err) {
    console.error('[ranks] okunamadı:', err);
    return NextResponse.json({ error: 'Seviyeler şu an okunamıyor.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
