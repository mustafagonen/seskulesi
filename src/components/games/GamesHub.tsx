'use client';

import { useEffect, useRef, useState } from 'react';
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
import { matchOver } from '@/lib/games/okeyplus/engine';

const GAME_IDS: StoreGameId[] = ['okey', 'linkup', 'blackjack', 'batak', 'poker'];
const isGame = (v: GamesView): v is StoreGameId => (GAME_IDS as string[]).includes(v);

type SeatLike = { type: string; userId: string };
const humansOf = (seats: SeatLike[]) => seats.filter((s) => s.type === 'human').length;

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
  const { tables } = useServerGame('okeyplus', 'okeytables', roomId, userId);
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
  // Arka plandaki sekmede tarayıcı zamanlayıcıları yavaşlatır; sekmeye dönünce
  // bekleyen adımlar (bot hamlesi, süre dolumu) hemen işlensin.
  const [wake, setWake] = useState(0);
  useEffect(() => {
    const onVis = () => { if (document.visibilityState === 'visible') setWake((n) => n + 1); };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('online', onVis);
    return () => { document.removeEventListener('visibilitychange', onVis); window.removeEventListener('online', onVis); };
  }, []);
  const phaseSeen = useRef(new Map<string, { phase: string; at: number }>());
  useEffect(() => {
    let stop = false;
    fetch('/api/games/kule101', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomId, op: 'sweep', permissions: true }),
    })
      .then((res) => res.json())
      .then((data) => {
        if (!stop && typeof data.canClear === 'boolean') setCanClear(data.canClear);
      })
      .catch(() => {});
    return () => { stop = true; };
  }, [roomId]);
  useEffect(() => {
    const now = Date.now();
    let next = Infinity;
    const arm = (key: string, phase: string, wait: number) => {
      const prev = phaseSeen.current.get(key);
      if (!prev || prev.phase !== phase) phaseSeen.current.set(key, { phase, at: now });
      next = Math.min(next, (phaseSeen.current.get(key)?.at ?? now) + wait);
    };
    let okey = false;
    let idle = false;
    for (const table of tables) {
      const phase = table.state.phase;
      if (phase === 'playing' && table.state.turnDeadline) {
        okey = true;
        next = Math.min(next, table.state.turnDeadline + 200);
      } else if (phase === 'finished') {
        okey = true;
        idle = true;
        arm(`ok:${table.id}`, phase, matchOver(table.state) ? 90_000 : 25_000);
      } else if (phase === 'lobby') {
        okey = true;
        idle = true;
        arm(`ok:${table.id}`, phase, 15 * 60_000);
      }
    }
    let linkup = false;
    for (const match of matches) {
      const state = match.state;
      if (state.phase === 'playing' || state.phase === 'roundEnd') {
        linkup = true;
        const due = state.phase === 'roundEnd' ? state.nextAt : state.deadline;
        const plan = state.plan?.at ?? Infinity;
        next = Math.min(next, due + 200, plan + 200);
      } else if (state.phase === 'finished') {
        linkup = true;
        idle = true;
        arm(`lu:${match.id}`, state.phase, 45_000);
      } else if (state.phase === 'lobby') {
        linkup = true;
        idle = true;
        arm(`lu:${match.id}`, state.phase, 15 * 60_000);
      }
    }
    let casino = false;
    if (bj && bj.seats.some(Boolean)) {
      casino = true;
      if (bj.phase === 'betting') {
        if (bj.deadline) next = Math.min(next, bj.deadline + 200);
        else arm('bj', `betting-${bj.round}`, 11 * 60_000);
      } else {
        const due = bj.phase === 'dealer' ? bj.settleAt : bj.phase === 'payout' ? bj.nextAt : bj.deadline;
        next = Math.min(next, due + 400);
      }
    }
    let batakOn = false;
    for (const bt of batak.tables) {
      const st = bt.state;
      if (st.phase === 'finished') {
        batakOn = true; idle = true; arm(`bt:${bt.id}`, st.phase, 60_000);
      } else if (st.phase === 'lobby') {
        batakOn = true; idle = true; arm(`bt:${bt.id}`, st.phase, 15 * 60_000);
      } else {
        batakOn = true;
        const due = st.phase === 'trickEnd' || st.phase === 'handEnd' ? st.nextAt : (st.botAt || st.deadline);
        if (due) next = Math.min(next, due + 300);
      }
    }
    let pokerOn = false;
    for (const pt of poker.tables) {
      const st = pt.state;
      pokerOn = true;
      if (st.phase === 'finished') {
        idle = true; arm(`pk:${pt.id}`, st.phase, 90_000);
      } else if (st.phase === 'lobby') {
        idle = true; arm(`pk:${pt.id}`, st.phase, 15 * 60_000);
      } else {
        const due = st.phase === 'deal' || st.phase === 'handEnd' ? st.nextAt : (st.botAt || st.deadline);
        if (due) next = Math.min(next, due + 300);
      }
    }
    if (!okey && !linkup && !casino && !batakOn && !pokerOn) return;
    let stop = false;
    const id = window.setTimeout(() => {
      if (stop) return;
      const games = okey ? (idle ? ['okeyplus', 'kule101'] : ['okeyplus']) : [];
      fetch('/api/games/kule101', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId, op: 'sweep', games, linkup, blackjack: casino, batak: batakOn, poker: pokerOn }),
      })
        .then((res) => res.json())
        .then((data) => {
          if (!stop && typeof data.canClear === 'boolean') setCanClear(data.canClear);
        })
        .catch(() => {});
    }, Math.max(400, next - Date.now()));
    return () => { stop = true; window.clearTimeout(id); };
  }, [roomId, tables, matches, bj, batak.tables, poker.tables, wake]);
  const clearGames = async () => {
    const res = await fetch('/api/games/kule101', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomId, op: 'clear' }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Oyunlar kapatılamadı.');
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
