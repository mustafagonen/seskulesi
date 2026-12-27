'use client';

import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { ChevronRight, Headphones, LayoutGrid } from 'lucide-react';
import { useOkeyPlusUi, type GamesView } from '@/providers/OkeyPlusProvider';
import { OkeyPlusGameLayer } from './OkeyPlusGameLayer';
import { LinkupGameLayer } from './LinkupGameLayer';
import { BlackjackGameLayer } from './BlackjackGameLayer';
import { BatakGameLayer } from './BatakGameLayer';
import { PokerGameLayer } from './PokerGameLayer';
import { GAME_INFO, GamesStore, type GameLive, type StoreGameId } from './GamesStore';
import { useServerGame } from '@/hooks/useServerGame';
import { useLinkupGame } from '@/hooks/useLinkupGame';
import { useBlackjackGame } from '@/hooks/useBlackjackGame';
import { useBatakGame } from '@/hooks/useBatakGame';
import { usePokerGame } from '@/hooks/usePokerGame';
import { useTableDriver, type DrivenTable } from '@/hooks/useTableDriver';
import { useVoiceGlobal } from '@/providers/VoiceProvider';
import { applyPackets, gameCall, type LiveReply } from '@/lib/games/live-client';
import type { LivePacket } from '@/lib/games/live-types';
import { matchOver } from '@/lib/games/okeyplus/engine';

const GAME_IDS: StoreGameId[] = ['okey', 'linkup', 'blackjack', 'batak', 'poker'];
const isGame = (v: GamesView): v is StoreGameId => (GAME_IDS as string[]).includes(v);

type SeatLike = { type: string; userId: string };
const humansOf = (seats: SeatLike[]) => seats.filter((s) => s.type === 'human').length;
const humanIds = (seats: SeatLike[]) => seats.filter((s) => s.type === 'human').map((s) => s.userId);

/**
 * Bir oyunun içindeyken her zaman aynı köşede duran gezinme: mağazaya ya da
 * sesli odaya tek dokunuşla dönülür. Oyun arka planda sürer.
 */
function GameDock({ game, onStore, onRoom }: { game: StoreGameId; onStore: () => void; onRoom: () => void }) {
  return (
    <nav className="gx-dock" aria-label="Oyun gezinmesi">
      <span className="gx-dock-game" aria-hidden>
        <i className="gx-dock-art">{GAME_INFO[game].art}</i>
      </span>
      <button type="button" className="gx-dock-btn" onClick={onStore} title="Oyun Mağazası">
        <LayoutGrid size={15} strokeWidth={2.4} />
        <span>Mağaza</span>
      </button>
      <button type="button" className="gx-dock-btn room" onClick={onRoom} title="Sesli odaya dön; oyun sürer">
        <Headphones size={15} strokeWidth={2.4} />
        <span>Odaya dön</span>
      </button>
    </nav>
  );
}

/** Sesli odadayken süren masaya geri dönüş kısayolu. */
function ResumePill({ games, onOpen, onStore }: { games: StoreGameId[]; onOpen: (id: StoreGameId) => void; onStore: () => void }) {
  const first = games[0];
  const info = GAME_INFO[first];
  return (
    <div className="gx-resume" role="status">
      <span className="gx-resume-art" aria-hidden>{info.art}</span>
      <span className="gx-resume-text">
        <b>{info.name} masan sürüyor</b>
        <small>{games.length > 1 ? `+${games.length - 1} oyun daha seni bekliyor` : 'Sohbet ederken istediğin an dön'}</small>
      </span>
      <button type="button" className="gx-resume-go" onClick={() => onOpen(first)}>
        Masaya dön <ChevronRight size={15} strokeWidth={2.6} />
      </button>
      {games.length > 1 && (
        <button type="button" className="gx-resume-more" onClick={onStore} aria-label="Tüm oyunlar">
          <LayoutGrid size={15} />
        </button>
      )}
    </div>
  );
}

/** Oda sayfasındaki tüm oyun katmanları, mağaza ve aralarındaki geçişler. */
export function GamesHub({ roomId }: { roomId: string }) {
  const { view, setView } = useOkeyPlusUi();
  const { data: session } = useSession();
  const userId = session?.user?.id || session?.user?.email || '';
  const { tables } = useServerGame('okeyplus', roomId, userId);
  const { matches } = useLinkupGame(roomId);
  const blackjack = useBlackjackGame(roomId);
  const bj = blackjack.state;
  const batak = useBatakGame(roomId, userId);
  const poker = usePokerGame(roomId, userId);
  const seated = (seats: SeatLike[]) =>
    !!userId && seats.some((s) => s.type === 'human' && s.userId === userId);
  const bjSeats: SeatLike[] = bj ? bj.seats.map((x) => ({ type: x ? 'human' : 'open', userId: x?.userId ?? '' })) : [];
  const active: Record<StoreGameId, boolean> = {
    okey: tables.some((t) => seated(t.state.seats) && !matchOver(t.state)),
    linkup: matches.some((m) => seated(m.state.seats) && m.state.phase !== 'finished'),
    blackjack: !!bj && seated(bjSeats),
    batak: batak.tables.some((t) => seated(t.state.seats) && t.state.phase !== 'finished'),
    poker: poker.tables.some((t) => seated(t.state.seats) && t.state.phase !== 'finished'),
  };
  /** Mağazadaki canlı rozetler: kaç masa açık, kaç gerçek oyuncu oynuyor. */
  const live: Record<StoreGameId, GameLive> = {
    okey: { tables: tables.length, players: tables.reduce((n, t) => n + humansOf(t.state.seats), 0) },
    linkup: { tables: matches.length, players: matches.reduce((n, m) => n + humansOf(m.state.seats), 0) },
    blackjack: { tables: bjSeats.some((x) => x.type === 'human') ? 1 : 0, players: humansOf(bjSeats) },
    batak: { tables: batak.tables.length, players: batak.tables.reduce((n, t) => n + humansOf(t.state.seats), 0) },
    poker: { tables: poker.tables.length, players: poker.tables.reduce((n, t) => n + humansOf(t.state.seats), 0) },
  };
  const running = GAME_IDS.filter((id) => active[id]);

  const [canClear, setCanClear] = useState(false);
  useEffect(() => {
    let stop = false;
    gameCall<LiveReply & { canClear?: boolean }>('/api/games/live', { roomId, op: 'permissions' })
      .then((data) => { if (!stop) setCanClear(data.canClear === true); })
      .catch(() => {});
    return () => { stop = true; };
  }, [roomId]);

  /** Sunucunun boş ya da bitmiş masayı kaldırdığı süreler (küçük pay ile). */
  const idle = (rev: number, ms: number) => rev + ms + 500;
  const LOBBY = 15 * 60_000;
  const driven: DrivenTable[] = [
    ...tables.map((t) => ({
      game: 'okeyplus' as const, id: t.id, rev: t.rev, seated: humanIds(t.state.seats),
      due: t.state.phase === 'playing' ? t.state.turnDeadline || Infinity
        : idle(t.rev, t.state.phase === 'lobby' ? LOBBY : matchOver(t.state) ? 90_000 : 25_000),
    })),
    ...matches.map(({ id, rev, state: s }) => ({
      game: 'linkup' as const, id, rev, seated: humanIds(s.seats),
      due: s.phase === 'lobby' ? idle(rev, LOBBY)
        : s.phase === 'finished' ? idle(rev, 45_000)
          : s.phase === 'roundEnd' ? s.nextAt
            : Math.min(s.deadline, s.plan?.at ?? Infinity, s.q?.kind === 'career' && s.q.shown < s.q.path.length ? s.q.nextAt : Infinity),
    })),
    ...(bj ? [{
      game: 'blackjack' as const, id: 'main', rev: blackjack.rev, seated: humanIds(bjSeats),
      due: bj.phase === 'betting' ? bj.deadline || idle(blackjack.rev, bjSeats.some((x) => x.userId) ? 10 * 60_000 : 30_000)
        : bj.phase === 'dealer' ? bj.settleAt : bj.phase === 'payout' ? bj.nextAt : bj.deadline,
    }] : []),
    ...batak.tables.map(({ id, rev, state: s }) => ({
      game: 'batak' as const, id, rev, seated: humanIds(s.seats),
      due: s.phase === 'lobby' ? idle(rev, LOBBY)
        : s.phase === 'finished' ? idle(rev, 60_000)
          : (s.phase === 'trickEnd' || s.phase === 'handEnd' ? s.nextAt : s.botAt || s.deadline) || Infinity,
    })),
    ...poker.tables.map(({ id, rev, state: s }) => ({
      game: 'poker' as const, id, rev, seated: humanIds(s.seats),
      due: s.phase === 'lobby' ? idle(rev, LOBBY)
        : s.phase === 'finished' ? idle(rev, 90_000)
          : (s.phase === 'deal' || s.phase === 'handEnd' ? s.nextAt : s.botAt || s.deadline) || Infinity,
    })),
  ];
  const { participants } = useVoiceGlobal();
  useTableDriver(roomId, userId, driven, participants.map((p) => p.identity));

  const clearGames = async () => {
    const out = await gameCall<LiveReply & { packets?: LivePacket[] }>('/api/games/live', { roomId, op: 'clear' });
    applyPackets(roomId, out.packets ?? []);
  };

  const toStore = () => setView('store');
  const toRoom = () => setView('closed');

  return (
    <>
      <GamesStore open={view === 'store'} onPlay={(id) => setView(id)} onClose={toRoom} active={active} live={live} />
      <OkeyPlusGameLayer roomId={roomId} open={view === 'okey'} canClear={canClear} onClear={clearGames} />
      <LinkupGameLayer roomId={roomId} open={view === 'linkup'} canClear={canClear} onClear={clearGames} />
      <BlackjackGameLayer game={blackjack} open={view === 'blackjack'} />
      <BatakGameLayer game={batak} open={view === 'batak'} />
      <PokerGameLayer game={poker} open={view === 'poker'} />
      {isGame(view) && <GameDock key={view} game={view} onStore={toStore} onRoom={toRoom} />}
      {view === 'closed' && running.length > 0 && <ResumePill games={running} onOpen={(id) => setView(id)} onStore={toStore} />}
    </>
  );
}
