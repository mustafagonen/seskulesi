'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { ChevronRight, LayoutGrid } from 'lucide-react';
import { toast } from 'sonner';
import { useOkeyPlusUi, type GamesView } from '@/providers/OkeyPlusProvider';
import { OkeyPlusGameLayer } from './OkeyPlusGameLayer';
import { LinkupGameLayer } from './LinkupGameLayer';
import { BlackjackGameLayer } from './BlackjackGameLayer';
import { BatakGameLayer } from './BatakGameLayer';
import { PokerGameLayer } from './PokerGameLayer';
import { DeskAsk, GameDock, type Desk, type DeskStep } from './GameDock';
import { GAME_INFO, GamesStore, type GameLive, type StoreGameId } from './GamesStore';
import { useOkeyPlusGame } from '@/hooks/useOkeyPlusGame';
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

/** Koltuklu dört oyunun masasını ortak düğmelerin anladığı biçime çevirir. */
function deskOf<S extends { phase: string; hostId: string; seats: SeatLike[] }>(o: {
  userId: string;
  rows: { id: string; state: S }[];
  open: S | null;
  openId: string | null;
  select: (id: string | null) => void;
  over: (s: S) => boolean;
  leaveNote: string;
  leave: () => Promise<unknown>;
  dissolve: () => Promise<unknown>;
}): Desk {
  const sits = (s: S) => !!o.userId && humanIds(s.seats).includes(o.userId);
  const here = o.open && o.openId ? { id: o.openId, state: o.open } : null;
  const mine = here && sits(here.state) ? here : o.rows.find((r) => sits(r.state) && !o.over(r.state)) ?? null;
  const running = !!mine && mine.state.phase !== 'lobby' && !o.over(mine.state);
  const alone = !!mine && humansOf(mine.state.seats) === 1;
  // Listeye dönülmüş olabilir: işlem her zaman oturduğum masaya gider.
  const pick = () => { if (mine && mine.id !== o.openId) o.select(mine.id); };
  return {
    at: here && here !== mine ? 'watch' : mine ? 'seat' : null,
    host: mine?.state.hostId === o.userId,
    leaveNote: running ? o.leaveNote : '',
    endNote: running || !alone ? 'Oyun herkes için biter ve masadaki herkes kalkar.' : '',
    leave: async () => {
      if (mine) {
        pick();
        // Başlamamış ya da bitmiş masada tek başınaysam boş masa da kalkar.
        await (alone && !running ? o.dissolve() : o.leave());
      }
      o.select(null);
    },
    dissolve: async () => { pick(); await o.dissolve(); },
  };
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
  const okey = useOkeyPlusGame(roomId, userId);
  const { tables } = okey;
  const linkup = useLinkupGame(roomId);
  const { matches } = linkup;
  const blackjack = useBlackjackGame(roomId);
  const bj = blackjack.state;
  const batak = useBatakGame(roomId, userId);
  const poker = usePokerGame(roomId, userId);
  const seated = (seats: SeatLike[]) =>
    !!userId && seats.some((s) => s.type === 'human' && s.userId === userId);
  /** Kalkmış ama eli bitene kadar koltuğu duran oyuncu artık masada sayılmaz. */
  const bjSeats: SeatLike[] = bj ? bj.seats.map((x) => ({ type: x ? 'human' : 'open', userId: x && !x.leaving ? x.userId : '' })) : [];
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

  /* ── Ortak düğmeler: kalk, kapat, dağıt ── */
  const bjMe = bj?.seats.find((x) => x?.userId === userId && !x.leaving) ?? null;
  const bjHand = !!bjMe && bjMe.hands.length > 0 && (bj?.phase === 'playing' || bj?.phase === 'insurance');
  const BOT_TAKES = 'Oyun sürüyor. Kalkarsan yerine bot geçer; masa sürdükçe bir botun yerine yeniden oturabilirsin.';
  const desks: Record<StoreGameId, Desk> = {
    okey: deskOf({
      userId, rows: tables, open: okey.table, openId: okey.tableId, select: okey.selectTable, over: matchOver, leaveNote: BOT_TAKES,
      leave: () => okey.dispatch({ type: 'leave', userId }), dissolve: okey.dissolve,
    }),
    linkup: deskOf({
      userId, rows: matches, open: linkup.match, openId: linkup.matchId, select: linkup.selectMatch, over: (s) => s.phase === 'finished',
      leaveNote: 'Maç sürüyor. Kalkarsan maçı rakibin kazanır.',
      leave: () => linkup.dispatch({ type: 'leave', userId }), dissolve: linkup.dissolve,
    }),
    batak: deskOf({
      userId, rows: batak.tables, open: batak.table, openId: batak.tableId, select: batak.selectTable, over: (s) => s.phase === 'finished',
      leaveNote: BOT_TAKES, leave: () => batak.dispatch({ type: 'leave' }), dissolve: batak.dissolve,
    }),
    poker: deskOf({
      userId, rows: poker.tables, open: poker.table, openId: poker.tableId, select: poker.selectTable, over: (s) => s.phase === 'finished',
      leaveNote: 'Oyun sürüyor. Kalkarsan bu masadaki fişlerini bırakırsın.',
      leave: () => poker.dispatch({ type: 'leave' }), dissolve: poker.dissolve,
    }),
    blackjack: {
      at: bjMe ? 'seat' : null,
      host: !!bjMe && bj?.hostId === userId,
      leaveNote: bjHand ? 'Elin sürüyor. Kalkarsan şu anki kartlarınla durursun; sonuç fişine işlenir.' : '',
      endNote: bjHand
        ? 'Oyun herkes için biter. Senin elin şu anki kartlarınla sonuçlanır; elini bitirmemiş oyuncular bahsini geri alır.'
        : humansOf(bjSeats) > 1 ? 'Oyun herkes için biter. Herkes fişiyle masadan kalkar.' : '',
      leave: async () => { if (bjMe) await blackjack.dispatch({ type: 'leave' }); },
      dissolve: blackjack.dissolve,
    },
  };
  const [ask, setAsk] = useState<{ game: StoreGameId; step: DeskStep } | null>(null);
  const closeAsk = useCallback(() => setAsk(null), []);
  const [busy, setBusy] = useState(false);
  /** Benim kaldırdığım masalar için "kapatıldı" bildirimi çıkmaz. */
  const own = useRef(0);
  const doStep = async (game: StoreGameId, step: DeskStep) => {
    setAsk(null);
    if (busy) return;
    setBusy(true);
    own.current = Date.now();
    try {
      await (step === 'end' ? desks[game].dissolve() : desks[game].leave());
      if (step === 'end') toast.success('Masa dağıtıldı.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'İşlem yapılamadı, tekrar dene.');
    } finally {
      setBusy(false);
      if (step === 'quit') toRoom();
    }
  };
  const noteOf = (game: StoreGameId, step: DeskStep) => {
    if (step === 'end') return desks[game].endNote;
    // İzlerken "kalk" yalnızca izlemeyi bırakır; başka masadaki koltuğa dokunmaz.
    return step === 'stand' && desks[game].at === 'watch' ? '' : desks[game].leaveNote;
  };
  const onStep = (game: StoreGameId, step: DeskStep) => {
    if (step === 'stand' && desks[game].at === 'watch') selectOf[game](null);
    else if (noteOf(game, step)) setAsk({ game, step });
    else void doStep(game, step);
  };
  const selectOf: Record<StoreGameId, (id: null) => void> = {
    okey: okey.selectTable, linkup: linkup.selectMatch, batak: batak.selectTable, poker: poker.selectTable, blackjack: () => {},
  };
  const stepsFor = (game: StoreGameId) => ({ onLeave: () => onStep(game, 'stand'), onDissolve: () => onStep(game, 'end') });

  // Oturduğum masayı başkası kaldırırsa (kuran dağıttı, komutan kapattı) ekran sebepsiz değişmiş gibi durmasın.
  const all = [
    ...tables.map((t) => ({ key: `okey/${t.id}`, on: seated(t.state.seats) && !matchOver(t.state) })),
    ...matches.map((m) => ({ key: `linkup/${m.id}`, on: seated(m.state.seats) && m.state.phase !== 'finished' })),
    ...batak.tables.map((t) => ({ key: `batak/${t.id}`, on: seated(t.state.seats) && t.state.phase !== 'finished' })),
    ...poker.tables.map((t) => ({ key: `poker/${t.id}`, on: seated(t.state.seats) && t.state.phase !== 'finished' })),
    ...(bj ? [{ key: 'blackjack/main', on: !!bjMe }] : []),
  ];
  const openKeys = all.map((x) => x.key).join(' ');
  const myKeys = all.filter((x) => x.on).map((x) => x.key).join(' ');
  const wasMine = useRef('');
  useEffect(() => {
    const open = new Set(openKeys.split(' '));
    const gone = wasMine.current.split(' ').filter((k) => k && !open.has(k));
    wasMine.current = myKeys;
    if (Date.now() - own.current < 5_000) return;
    for (const k of gone) toast.info(`${GAME_INFO[k.split('/')[0] as StoreGameId].name} masası kapatıldı.`);
  }, [openKeys, myKeys]);

  return (
    <>
      <GamesStore open={view === 'store'} onPlay={(id) => setView(id)} onClose={toRoom} active={active} live={live} />
      <OkeyPlusGameLayer game={okey} {...stepsFor('okey')} open={view === 'okey'} canClear={canClear} onClear={clearGames} />
      <LinkupGameLayer game={linkup} {...stepsFor('linkup')} open={view === 'linkup'} canClear={canClear} onClear={clearGames} />
      <BlackjackGameLayer game={blackjack} open={view === 'blackjack'} />
      <BatakGameLayer game={batak} {...stepsFor('batak')} open={view === 'batak'} />
      <PokerGameLayer game={poker} {...stepsFor('poker')} open={view === 'poker'} />
      {isGame(view) && <GameDock key={view} game={view} desk={desks[view]} busy={busy} onStore={toStore} onRoom={toRoom} onStep={(step) => onStep(view, step)} />}
      {ask && ask.game === view && noteOf(ask.game, ask.step) && (
        <DeskAsk step={ask.step} note={noteOf(ask.game, ask.step)} onYes={() => void doStep(ask.game, ask.step)} onNo={closeAsk} />
      )}
      {view === 'closed' && running.length > 0 && <ResumePill games={running} onOpen={(id) => setView(id)} onStore={toStore} />}
    </>
  );
}
