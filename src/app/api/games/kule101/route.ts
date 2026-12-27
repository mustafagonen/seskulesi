import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { announce, GameError, ID_RE, noteQuota } from '@/lib/games/live';
import { actOnTable, createTable, dissolveTable, GAME_KEYS, viewTable } from '@/lib/games/kule101/server';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

interface Body {
  game?: string;
  roomId?: string;
  tableId?: string;
  op?: 'create' | 'act' | 'view' | 'dissolve';
  action?: Record<string, unknown>;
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

  const game = GAME_KEYS.find((g) => g === body.game) ?? 'kule101';
  const roomId = body.roomId || '';
  const tableId = body.tableId || '';
  if (!ID_RE.test(roomId) || (tableId && !ID_RE.test(tableId))) {
    return NextResponse.json({ error: 'Geçersiz oda ya da masa.' }, { status: 400, headers: NO_STORE });
  }

  const userId = session.user.id || session.user.email || '';
  if (!userId) {
    return NextResponse.json({ error: 'Oturum gerekli.' }, { status: 401, headers: NO_STORE });
  }
  const name = (session.user.nickname || session.user.name || 'Oyuncu').slice(0, 24);

  try {
    switch (body.op) {
      case 'create': {
        const out = await announce(roomId, await createTable(game, roomId, userId, name));
        return NextResponse.json({ ok: true, ...out }, { headers: NO_STORE });
      }
      case 'view': {
        if (!tableId) throw new GameError('Masa seçili değil.');
        const state = await viewTable(game, roomId, tableId, userId, [session.user.id || '', session.user.email || '']);
        return NextResponse.json({ ok: true, state, serverNow: Date.now() }, { headers: NO_STORE });
      }
      case 'act': {
        if (!tableId || !body.action || typeof body.action !== 'object') throw new GameError('Geçersiz hamle.');
        const out = await announce(roomId, await actOnTable(game, roomId, tableId, userId, name, body.action));
        return NextResponse.json({ ok: true, ...out }, { headers: NO_STORE });
      }
      case 'dissolve': {
        if (!tableId) throw new GameError('Masa seçili değil.');
        const out = await announce(roomId, { packet: await dissolveTable(game, roomId, tableId, userId) });
        return NextResponse.json({ ok: true, ...out }, { headers: NO_STORE });
      }
      default:
        throw new GameError('Bilinmeyen işlem.');
    }
  } catch (e) {
    if (e instanceof GameError) {
      return NextResponse.json({ error: e.message }, { status: e.status, headers: NO_STORE });
    }
    if (noteQuota(e)) {
      return NextResponse.json({ error: 'Sunucu biraz yoğun. El az sonra açılır.' }, { status: 429, headers: NO_STORE });
    }
    console.error('kule101 route error:', e);
    return NextResponse.json({ error: 'Hamle uygulanamadı.' }, { status: 500, headers: NO_STORE });
  }
}
