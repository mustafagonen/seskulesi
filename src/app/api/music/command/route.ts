import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { advanceIfCurrent, handleMusicCommand } from '@/lib/music/engine';
import { parseMusicCommand } from '@/lib/music/parse-command';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

interface Body {
  roomId?: string;
  text?: string;
  action?: 'command' | 'advance' | 'time';
  videoId?: string;
  version?: number;
}

export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: 'Oturum gerekli.' }, { status: 401, headers: NO_STORE });
  }

  let body: Body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Geçersiz istek.' }, { status: 400, headers: NO_STORE });
  }

  const roomId = (body.roomId || '').trim();
  if (!roomId || roomId.length > 80) {
    return NextResponse.json({ error: 'Geçersiz oda.' }, { status: 400, headers: NO_STORE });
  }

  if (body.action === 'time') {
    return NextResponse.json({ ok: true, serverNow: Date.now() }, { headers: NO_STORE });
  }

  if (body.action === 'advance') {
    const state = await advanceIfCurrent(roomId, String(body.videoId || ''), Number(body.version) || 0);
    return NextResponse.json({ ok: true, state }, { headers: NO_STORE });
  }

  const text = (body.text || '').trim();
  if (!parseMusicCommand(text)) {
    return NextResponse.json({ error: 'not_a_command' }, { status: 400, headers: NO_STORE });
  }

  const userId = session.user.id || session.user.email || 'anon';
  const userName = session.user.nickname || session.user.name || 'Kullanıcı';

  const result = await handleMusicCommand({
    roomId,
    text,
    userId,
    userName,
    userEmail: session.user.email,
  });
  const status = result.ok ? 200 : (result.error === 'no_admin' ? 503 : 400);
  return NextResponse.json(result, { status, headers: NO_STORE });
}
