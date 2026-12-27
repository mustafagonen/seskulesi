import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { GameError, gameDb, ID_RE, noteQuota, publish, quotaHot, dropTable, storedTables, tableRef } from '@/lib/games/live';
import { LIVE_GAMES, type LiveDoc, type LiveGame, type LivePacket } from '@/lib/games/live-types';
import * as batak from '@/lib/games/batak/server';
import * as blackjack from '@/lib/games/blackjack/server';
import * as linkup from '@/lib/games/linkup/server';
import * as poker from '@/lib/games/poker/server';
import { canClearGames, closeStored, publicDoc, sweepTable } from '@/lib/games/kule101/server';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };
const MAX_SWEEP = 12;

interface Body {
  roomId?: string;
  op?: 'list' | 'sweep' | 'permissions' | 'clear';
  tables?: { game?: string; tableId?: string }[];
}

function openView(game: LiveGame, data: FirebaseFirestore.DocumentData): LiveDoc | null {
  switch (game) {
    case 'batak': return batak.publicDoc(data);
    case 'poker': return poker.publicDoc(data);
    case 'linkup': return linkup.publicDoc(data);
    case 'blackjack': return blackjack.publicDoc(data);
    default: return publicDoc(game, data);
  }
}

function sweep(game: LiveGame, roomId: string, tableId: string) {
  switch (game) {
    case 'batak': return batak.sweepTable(roomId, tableId);
    case 'poker': return poker.sweepTable(roomId, tableId);
    case 'linkup': return linkup.sweepTable(roomId, tableId);
    case 'blackjack': return blackjack.sweepTable(roomId);
    default: return sweepTable(game, roomId, tableId);
  }
}

/** Odadaki tüm masaların elleri kapalı görünümü. */
async function listTables(roomId: string): Promise<LivePacket[]> {
  const [tables, bj] = await Promise.all([storedTables(roomId), tableRef('blackjack', roomId, blackjack.TABLE_ID).get()]);
  if (bj.exists) tables.push({ game: 'blackjack', tableId: blackjack.TABLE_ID, data: bj.data() ?? {} });
  return tables.flatMap(({ game, tableId, data }) => {
    const doc = LIVE_GAMES.includes(game) ? openView(game, data) : null;
    return doc ? [{ game, tableId, rev: Number(data.rev) || 0, doc }] : [];
  });
}

/** Odadaki tüm masaları kapatır; blackjack fişleri cüzdanlara döner. */
async function clearTables(roomId: string): Promise<LivePacket[]> {
  const tables = await storedTables(roomId);
  const batch = gameDb().batch();
  const packets = tables.map((t) => (t.game === 'okeyplus' || t.game === 'kule101'
    ? closeStored(batch, t.game, roomId, t.tableId, t.data)
    : dropTable(batch, t.game, roomId, t.tableId, t.data)));
  if (packets.length) await batch.commit();
  const bj = await blackjack.closeBlackjack(roomId);
  return bj ? [...packets, bj] : packets;
}

export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id || session?.user?.email || '';
  if (!session?.user || !userId) return NextResponse.json({ error: 'Oturum gerekli.' }, { status: 401, headers: NO_STORE });

  let body: Body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Geçersiz istek.' }, { status: 400, headers: NO_STORE });
  }
  const roomId = body.roomId || '';
  if (!ID_RE.test(roomId)) return NextResponse.json({ error: 'Geçersiz oda.' }, { status: 400, headers: NO_STORE });

  try {
    if (quotaHot()) throw new GameError('Sunucu biraz yoğun. Az sonra tekrar dene.', 429);
    switch (body.op) {
      case 'list': {
        const at = Date.now();
        const packets = await listTables(roomId);
        return NextResponse.json({ ok: true, at, packets, serverNow: Date.now() }, { headers: NO_STORE });
      }
      case 'sweep': {
        const targets = (Array.isArray(body.tables) ? body.tables : []).slice(0, MAX_SWEEP).flatMap((t) => {
          const game = LIVE_GAMES.find((g) => g === t?.game);
          return game && typeof t.tableId === 'string' && ID_RE.test(t.tableId) ? [{ game, tableId: t.tableId }] : [];
        });
        const results = await Promise.all(targets.map((t) => sweep(t.game, roomId, t.tableId)));
        await publish(roomId, results.filter((r) => r.changed).map((r) => r.packet));
        return NextResponse.json({ ok: true, packets: results.map((r) => r.packet), serverNow: Date.now() }, { headers: NO_STORE });
      }
      case 'permissions': {
        const canClear = await canClearGames(userId, session.user.email, roomId);
        return NextResponse.json({ ok: true, canClear }, { headers: NO_STORE });
      }
      case 'clear': {
        if (!await canClearGames(userId, session.user.email, roomId)) {
          throw new GameError('Açık oyunları yalnızca komutan kapatabilir.', 403);
        }
        const packets = await clearTables(roomId);
        await publish(roomId, packets);
        return NextResponse.json({ ok: true, packets, removed: packets.length, serverNow: Date.now() }, { headers: NO_STORE });
      }
      default:
        throw new GameError('Bilinmeyen işlem.');
    }
  } catch (e) {
    if (e instanceof GameError) return NextResponse.json({ error: e.message }, { status: e.status, headers: NO_STORE });
    if (noteQuota(e)) return NextResponse.json({ error: 'Sunucu biraz yoğun. Az sonra tekrar dene.' }, { status: 429, headers: NO_STORE });
    console.error('games/live route error:', e);
    return NextResponse.json({ error: 'Masalar okunamadı.' }, { status: 500, headers: NO_STORE });
  }
}
