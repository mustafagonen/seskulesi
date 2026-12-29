import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { actOnTable, bustBoard, dissolveTable, GameError, ID_RE } from '@/lib/games/blackjack/server';
import { announce, noteQuota } from '@/lib/games/live';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

/** İflas tablosu: kim kaç kez battı. */
export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id || session?.user?.email || '';
  if (!userId) return NextResponse.json({ error: 'Oturum gerekli.' }, { status: 401, headers: NO_STORE });
  try {
    const board = await bustBoard(userId, Number(request.nextUrl.searchParams.get('since')) || 0);
    return NextResponse.json({ ok: true, board }, { headers: NO_STORE });
  } catch (e) {
    if (e instanceof GameError) return NextResponse.json({ error: e.message }, { status: e.status, headers: NO_STORE });
    if (noteQuota(e)) return NextResponse.json({ error: 'Sunucu biraz yoğun. Bir an sonra tekrar dene.' }, { status: 429, headers: NO_STORE });
    console.error('blackjack bust board error:', e);
    return NextResponse.json({ error: 'İflas tablosu okunamadı.' }, { status: 500, headers: NO_STORE });
  }
}

export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturum gerekli.' }, { status: 401, headers: NO_STORE });

  let body: { roomId?: string; op?: 'dissolve'; action?: Record<string, unknown> };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Geçersiz istek.' }, { status: 400, headers: NO_STORE });
  }
  const roomId = body.roomId || '';
  if (!ID_RE.test(roomId)) return NextResponse.json({ error: 'Geçersiz oda.' }, { status: 400, headers: NO_STORE });
  const userId = session.user.id || session.user.email || '';
  if (!userId) return NextResponse.json({ error: 'Oturum gerekli.' }, { status: 401, headers: NO_STORE });
  const name = (session.user.nickname || session.user.name || 'Oyuncu').slice(0, 20);

  try {
    if (body.op === 'dissolve') {
      const out = await announce(roomId, { packet: await dissolveTable(roomId, userId) });
      return NextResponse.json({ ok: true, ...out }, { headers: NO_STORE });
    }
    if (!body.action || typeof body.action !== 'object') throw new GameError('Geçersiz hamle.');
    const out = await announce(roomId, await actOnTable(roomId, userId, name, body.action));
    return NextResponse.json({ ok: true, ...out }, { headers: NO_STORE });
  } catch (e) {
    if (e instanceof GameError) return NextResponse.json({ error: e.message }, { status: e.status, headers: NO_STORE });
    if (noteQuota(e)) return NextResponse.json({ error: 'Sunucu biraz yoğun. Bir an sonra tekrar dene.' }, { status: 429, headers: NO_STORE });
    console.error('blackjack route error:', e);
    return NextResponse.json({ error: 'Hamle uygulanamadı.' }, { status: 500, headers: NO_STORE });
  }
}
