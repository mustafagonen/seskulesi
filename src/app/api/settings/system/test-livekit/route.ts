import { NextRequest, NextResponse } from 'next/server';
import { requireSuperCommander } from '@/lib/admin-guard';
import { testLiveKitConnection } from '@/lib/livekit';
import { SettingsValidationError } from '@/lib/system-settings';

export const dynamic = 'force-dynamic';

/**
 * Kaydetmeden önce (veya sonra) LiveKit bağlantısını sınar.
 * Gövde: { url?, apiKey?, apiSecret? } — boş secret, kayıtlı secret ile denenir.
 */
export async function POST(request: NextRequest) {
  const auth = await requireSuperCommander();
  if (!auth.ok) return auth.response;

  let draft: { url?: string; apiKey?: string; apiSecret?: string } | undefined;
  try {
    const body = await request.json().catch(() => ({}));
    if (body && typeof body === 'object') {
      draft = {
        url: typeof body.url === 'string' ? body.url : undefined,
        apiKey: typeof body.apiKey === 'string' ? body.apiKey : undefined,
        apiSecret: typeof body.apiSecret === 'string' ? body.apiSecret : undefined,
      };
    }
    const result = await testLiveKitConnection(draft);
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof SettingsValidationError) {
      return NextResponse.json({ ok: false, error: error.message, field: error.field }, { status: 400 });
    }
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : 'Bağlantı testi başarısız.' },
      { status: 500 }
    );
  }
}
