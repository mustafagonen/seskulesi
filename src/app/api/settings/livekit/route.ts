import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { isSuper } from '@/lib/roles';
import { getLiveKitSettingsDraft, saveLiveKitSettings } from '@/lib/livekit';

async function authorizeSuperCommander() {
  const session = await getServerSession(authOptions);
  if (!isSuper(session?.user?.email)) {
    return NextResponse.json({ error: 'Bu sayfaya erişim yetkiniz yok.' }, { status: 403 });
  }
  return null;
}

export async function GET() {
  const denied = await authorizeSuperCommander();
  if (denied) return denied;

  try {
    return NextResponse.json(await getLiveKitSettingsDraft(), {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    console.error('LiveKit ayarları okunamadı:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'LiveKit ayarları okunamadı.' },
      { status: 503 }
    );
  }
}

export async function PUT(request: NextRequest) {
  const denied = await authorizeSuperCommander();
  if (denied) return denied;

  try {
    const body = await request.json();
    if (
      typeof body.url !== 'string' ||
      typeof body.apiKey !== 'string' ||
      (body.apiSecret !== undefined && typeof body.apiSecret !== 'string')
    ) {
      return NextResponse.json({ error: 'Geçersiz LiveKit ayarları.' }, { status: 400 });
    }

    const url = body.url.trim();
    if (!url || !body.apiKey.trim()) {
      return NextResponse.json({ error: 'URL ve API Key zorunludur.' }, { status: 400 });
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url);
    } catch {
      return NextResponse.json({ error: 'LiveKit URL geçerli değil.' }, { status: 400 });
    }

    if (!['wss:', 'ws:', 'https:', 'http:'].includes(parsedUrl.protocol)) {
      return NextResponse.json(
        { error: 'LiveKit URL ws, wss, http veya https ile başlamalıdır.' },
        { status: 400 }
      );
    }

    await saveLiveKitSettings({
      url,
      apiKey: body.apiKey,
      apiSecret: body.apiSecret,
    });

    return NextResponse.json({ success: true }, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    console.error('LiveKit ayarları kaydedilemedi:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'LiveKit ayarları kaydedilemedi.' },
      { status: 500 }
    );
  }
}
