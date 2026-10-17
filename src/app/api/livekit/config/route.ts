import { NextResponse } from 'next/server';
import { getLiveKitSettings } from '@/lib/livekit';

export async function GET() {
  try {
    const { url } = await getLiveKitSettings();
    return NextResponse.json(
      { url },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('LiveKit yapılandırması alınamadı:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'LiveKit yapılandırması alınamadı' },
      { status: 503 }
    );
  }
}
