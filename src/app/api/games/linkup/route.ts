import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { announce, noteQuota } from '@/lib/games/live';
import { actOnMatch, createMatch, dissolveMatch, GameError, ID_RE } from '@/lib/games/linkup/server';
import { searchPlayers } from '@/lib/games/linkup/players-db';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

interface Body {
  roomId?: string;
  matchId?: string;
  op?: 'create' | 'act' | 'dissolve';
  action?: Record<string, unknown>;
}

/** Cevap kutusundaki oyuncu araması (veri seti tarayıcıya gönderilmez). */
export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturum gerekli.' }, { status: 401, headers: NO_STORE });
  const q = (request.nextUrl.searchParams.get('q') || '').slice(0, 60);
  const list = searchPlayers(q, 8).map((p) => ({ id: p.id, label: p.name, sub: [p.country, p.born || ''].filter(Boolean).join(' · ') }));
  return NextResponse.json({ list }, { headers: { 'Cache-Control': 'private, max-age=300' } });
}

export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturum gerekli.' }, { status: 401, headers: NO_STORE });

  let body: Body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Geçersiz istek.' }, { status: 400, headers: NO_STORE });
  }

  const roomId = body.roomId || '';
  const matchId = body.matchId || '';
  if (!ID_RE.test(roomId) || (matchId && !ID_RE.test(matchId))) {
    return NextResponse.json({ error: 'Geçersiz oda ya da maç.' }, { status: 400, headers: NO_STORE });
  }
  const userId = session.user.id || session.user.email || '';
  if (!userId) return NextResponse.json({ error: 'Oturum gerekli.' }, { status: 401, headers: NO_STORE });
  const name = (session.user.nickname || session.user.name || 'Oyuncu').slice(0, 24);

  try {
    switch (body.op) {
      case 'create': {
        const out = await announce(roomId, await createMatch(roomId, userId, name));
        return NextResponse.json({ ok: true, ...out }, { headers: NO_STORE });
      }
      case 'act': {
        if (!matchId || !body.action || typeof body.action !== 'object') throw new GameError('Geçersiz hamle.');
        const out = await announce(roomId, await actOnMatch(roomId, matchId, userId, name, body.action));
        return NextResponse.json({ ok: true, ...out }, { headers: NO_STORE });
      }
      case 'dissolve': {
        if (!matchId) throw new GameError('Maç seçili değil.');
        const out = await announce(roomId, { packet: await dissolveMatch(roomId, matchId, userId) });
        return NextResponse.json({ ok: true, ...out }, { headers: NO_STORE });
      }
      default:
        throw new GameError('Bilinmeyen işlem.');
    }
  } catch (e) {
    if (e instanceof GameError) return NextResponse.json({ error: e.message }, { status: e.status, headers: NO_STORE });
    if (noteQuota(e)) return NextResponse.json({ error: 'Sunucu biraz yoğun. Bir an sonra tekrar dene.' }, { status: 429, headers: NO_STORE });
    console.error('linkup route error:', e);
    return NextResponse.json({ error: 'Hamle uygulanamadı.' }, { status: 500, headers: NO_STORE });
  }
}
