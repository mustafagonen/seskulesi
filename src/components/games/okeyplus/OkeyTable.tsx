'use client';

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import { serverClock } from '@/hooks/useServerGame';
import {
  autoMeldGroups,
  autoOpenGroups,
  AUTO_TURN_MS,
  BOT_TURN_MS,
  canTakeDiscard,
  findAttach,
  findSwap,
  heldTakenTile,
  HUMAN_TURN_MS,
  islekTile,
  matchOver,
  seatOf,
} from '@/lib/games/okeyplus/engine';
import {
  attachToMeld,
  canOpen,
  groupsPoints,
  isValidPair,
  isValidRun,
  isValidSet,
  leaveOne,
  solveHand,
  solvePairs,
  swapWildInMeld,
} from '@/lib/games/okeyplus/melds';
import { moveOnRack, packRack, rackGroups, RACK_SLOTS, ROW_SLOTS, syncRack, type Rack } from '@/lib/games/okeyplus/rack';
import { isWild, okeyFace, type Tile } from '@/lib/games/okeyplus/tiles';
import type { OkeyPlusAction, OkeyPlusState } from '@/lib/games/okeyplus/types';
import { OkeyTile } from './OkeyTile';
import { isMuted, setMuted, sfx } from './sound';

type Drag = {
  tileId: string;
  from: number | 'discard' | 'deck';
  x: number;
  y: number;
  ox: number;
  oy: number;
  w: number;
  h: number;
};

type Flight = {
  key: string;
  tile: Tile;
  closed: boolean;
  x: number;
  y: number;
  w: number;
  dx: number;
  dy: number;
  delay: number;
  quiet?: string;
};

type Banner = { key: string; title: string; sub?: string; tone: 'open' | 'win' | 'fine' | 'info' };
type Float = { key: string; seat: number; text: string; tone: 'good' | 'bad' | 'info' };
type OpenPlan = { mode: 'series' | 'pairs'; groups: Tile[][]; auto: boolean; points: number };

const COLOR_TR: Record<string, string> = { yellow: 'Sarı', red: 'Kırmızı', blue: 'Mavi', black: 'Siyah' };
const NEXT_HAND_SECONDS = 12;
/** El bitince son atışın uçuşu ve "bitirdi" duyurusu görünsün, puan tablosu sonra açılsın. */
const RESULT_DELAY_MS = 1600;
const FLY_MS = 460;
const DECK_BACK: Tile = { id: 'deck', fake: false, color: 'red', n: 0 };

function signed(n: number) {
  return n > 0 ? `+${n}` : `${n}`;
}

function shortName(name: string) {
  return name.length > 12 ? `${name.slice(0, 11)}…` : name;
}

/* ── Yazboz ── */
function Yazboz({ state, me }: { state: OkeyPlusState; me: number }) {
  const total = state.handLimit || 11;
  const done = state.sheet ?? [];
  const current = state.handNo || 1;
  const best = Math.min(...state.totals);
  return (
    <div className="ok-yazboz">
      <div className="ok-yazboz-row head">
        <span>El</span>
        {state.seats.map((s) => <span key={s.seat}>{s.name}</span>)}
      </div>
      {Array.from({ length: total }, (_, n) => {
        const row = done[n];
        const no = n + 1;
        const live = state.phase === 'playing' && no === current && !row;
        return (
          <div className={`ok-yazboz-row ${live ? 'live' : ''}`} key={no}>
            <span>{no}</span>
            {row
              ? row.map((v, i) => <span key={i} className={i === me ? 'me' : ''}>{signed(v)}</span>)
              : state.seats.map((s) => <span key={s.seat}>{live ? '…' : ''}</span>)}
          </div>
        );
      })}
      <div className="ok-yazboz-row total">
        <span>Toplam</span>
        {state.totals.map((t, i) => <span key={i} className={done.length && t === best ? 'best' : ''}>{signed(t)}</span>)}
      </div>
    </div>
  );
}

function Ranking({ state }: { state: OkeyPlusState }) {
  const order = [0, 1, 2, 3].sort((a, b) => state.totals[a] - state.totals[b] || a - b);
  return (
    <ol className="ok-rank">
      {order.map((seat, place) => (
        <li key={seat} className={place === 0 ? 'best' : ''}>
          <b>{place + 1}</b>
          <span>{state.seats[seat]?.name}</span>
          <em>{signed(state.totals[seat])}</em>
        </li>
      ))}
    </ol>
  );
}

/** Saniyede birkaç kez yenilenen sunucu saati. Süreler sunucuya göre yazıldığı için yerel saat kullanılmaz. */
function useServerNow(ms = 200) {
  const [now, setNow] = useState(() => serverClock());
  useEffect(() => {
    const id = window.setInterval(() => setNow(serverClock()), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return now;
}

function turnLimit(seat?: { type: string; auto?: boolean }) {
  if (seat?.type === 'bot') return BOT_TURN_MS;
  return seat?.auto ? AUTO_TURN_MS : HUMAN_TURN_MS;
}

function TurnClock({ name, mine, deadline, total }: { name: string; mine: boolean; deadline: number; total: number }) {
  const now = useServerNow();
  const left = Math.max(0, (deadline || now + total) - now);
  const sec = Math.ceil(left / 1000);
  const pct = Math.min(1, left / total);
  const urgent = sec <= 6;
  const dash = 94;
  useEffect(() => {
    if (mine && sec > 0 && sec <= 5) sfx.tick();
  }, [mine, sec]);
  return (
    <div className={`ok-turn ${mine ? 'mine' : ''} ${urgent ? 'urgent' : ''}`} aria-live="polite">
      <span className="ok-turn-ava">{name.slice(0, 1).toUpperCase()}</span>
      <span className="ok-turn-copy">
        <small>{mine ? 'Sıra sende' : 'Sıra'}</small>
        <b>{mine ? 'Taşını oyna' : name}</b>
      </span>
      <span className="ok-turn-ring" aria-label={`${sec} saniye`}>
        <svg viewBox="0 0 36 36">
          <circle cx="18" cy="18" r="15" />
          <circle cx="18" cy="18" r="15" style={{ strokeDasharray: `${Math.max(0, pct * dash)} ${dash}` }} />
        </svg>
        <em>{sec}</em>
      </span>
    </div>
  );
}

function TurnTimer({ deadline, total }: { deadline: number; total: number }) {
  const now = useServerNow();
  const left = Math.max(0, (deadline || now + total) - now);
  const pct = Math.min(100, (left / total) * 100);
  return (
    <div className="ok-timer" aria-hidden>
      <i className={pct < 30 ? 'urgent' : ''} style={{ width: `${pct}%` }} />
    </div>
  );
}

/* ── Oyuncu plakası ── */
function Plate({
  seat,
  player,
  place,
  active,
  count,
  total,
  openAt,
  opened,
  mode,
  deadline,
  float,
  onSit,
}: {
  seat: number;
  player?: { name: string; type: string; auto?: boolean };
  place: 'left' | 'across' | 'right' | 'me';
  active: boolean;
  count: number;
  total: number;
  openAt: number;
  opened: boolean;
  mode: 'series' | 'pairs' | null;
  deadline: number;
  float?: Float;
  onSit?: () => void;
}) {
  const bot = player?.type === 'bot' || !!player?.auto;
  const name = player?.name || 'Oyuncu';
  return (
    <div className={`ok-plate ${place} ${active ? 'is-turn' : ''} ${opened ? 'is-open' : ''} ${onSit ? 'has-sit' : ''}`} data-plate={seat}>
      <span className={`ok-avatar ${bot ? 'bot' : ''}`}>
        {bot ? (
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden><path d="M12 2a1 1 0 0 1 1 1v2h3a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3h3V3a1 1 0 0 1 1-1zM9 10a1.4 1.4 0 1 0 0 2.8A1.4 1.4 0 0 0 9 10zm6 0a1.4 1.4 0 1 0 0 2.8A1.4 1.4 0 0 0 15 10zm-6 5h6v1.5H9z" /></svg>
        ) : (
          name.slice(0, 1).toUpperCase()
        )}
      </span>
      <span className="ok-plate-name" title={name}>{name}</span>
      <span className="ok-plate-info">
        {opened ? (
          <em className="ok-open-badge" title={mode === 'pairs' ? `${openAt} çift ile açtı` : `${openAt} puan ile açtı`}>
            {mode === 'pairs' ? `${openAt} ÇİFT` : `AÇTI ${openAt || ''}`}
          </em>
        ) : null}
        {count > 0 && <span className="ok-plate-count" title="Elindeki taş">{count}</span>}
        <span className={`ok-plate-total ${total < 0 ? 'neg' : ''}`} title="Toplam puan">{signed(total)}</span>
      </span>
      {onSit && (
        <button type="button" className="ok-seat-sit" onClick={onSit} title={`${name} yerine otur`}>
          {place === 'left' || place === 'right' ? 'Otur' : 'Yerine otur'}
        </button>
      )}
      {active && <TurnTimer deadline={deadline} total={turnLimit(player)} />}
      {float && <span key={float.key} className={`ok-float ${float.tone}`}>{float.text}</span>}
    </div>
  );
}

/* ── Köşe atış yığını ── */
function Pile({
  seat,
  tiles,
  indicator,
  tag,
  tone,
  dim,
  onTopDown,
  onOpen,
  onClick,
  title,
  pileRef,
  quiet,
}: {
  seat: number;
  tiles: Tile[];
  indicator: Tile | null;
  tag?: string;
  tone?: 'take' | 'put' | 'risky' | 'finish';
  dim?: boolean;
  onTopDown?: (e: React.PointerEvent) => void;
  onOpen?: () => void;
  onClick?: () => void;
  title?: string;
  pileRef?: React.Ref<HTMLDivElement>;
  quiet: Set<string>;
}) {
  const shown = tiles.slice(-4);
  return (
    <div
      ref={pileRef}
      className={`ok-pile ${tone ? `is-${tone}` : ''} ${tiles.length ? '' : 'is-empty'}`}
      data-pile={seat}
      title={title}
      onClick={onClick}
    >
      <div className="ok-pile-stack">
        {shown.map((t, i) => {
          const depth = shown.length - 1 - i;
          const top = depth === 0;
          return (
            <div
              key={t.id}
              className={`ok-pile-tile ${top ? 'is-land' : ''} ${quiet.has(t.id) ? 'is-quiet' : ''}`}
              style={{ transform: `translate(${depth * 9}px, ${depth * -9}px)`, zIndex: 10 - depth }}
              onPointerDown={top && onTopDown ? onTopDown : undefined}
            >
              <OkeyTile tile={t} indicator={indicator} decorative dim={dim && top} />
            </div>
          );
        })}
        {!tiles.length && <span className="ok-pile-hole" />}
      </div>
      {tiles.length > 1 && onOpen && (
        <button type="button" className="ok-pile-count" onClick={(e) => { e.stopPropagation(); onOpen(); }} title="Atılan tüm taşlar">
          {tiles.length}
        </button>
      )}
      {tag && <span className={`ok-pile-tag ${tone ?? ''}`}>{tag}</span>}
    </div>
  );
}

/* ── Masadaki bir per ── */
function MeldRow({
  meld,
  owner,
  indicator,
  ready,
  hot,
  fresh,
  freshTiles,
  onPick,
}: {
  meld: { id: string; type: string; tiles: Tile[] };
  owner: number;
  indicator: Tile | null;
  ready: boolean;
  hot: boolean;
  fresh: boolean;
  freshTiles: Set<string>;
  onPick: () => void;
}) {
  return (
    <div
      className={`ok-meld ${meld.type} ${ready ? 'is-ready' : ''} ${hot ? 'is-hot' : ''} ${fresh ? 'is-new' : ''}`}
      data-drop="meld"
      data-owner={owner}
      data-meld={meld.id}
      onClick={onPick}
    >
      {meld.tiles.map((tile, i) => (
        <span key={tile.id} className={`ok-meld-tile ${freshTiles.has(tile.id) ? 'is-added' : ''}`} style={{ '--i': i } as React.CSSProperties}>
          <OkeyTile tile={tile} indicator={indicator} small decorative />
        </span>
      ))}
    </div>
  );
}

/* ── Açma göstergesi: ıstakadaki perlerin puanı ve çift sayısı ── */
function Meter({ points, pairs, best, bestPairs }: { points: number; pairs: number; best: number; bestPairs: number }) {
  const pct = Math.min(100, (points / 101) * 100);
  const ready = points >= 101;
  const pairReady = pairs >= 5;
  return (
    <div className={`ok-meter ${ready ? 'is-ready' : ''}`} title="Istakada dizili geçerli perlerin puanı">
      <span className="ok-meter-top">
        <small>Seri</small>
        <b>{points}</b>
        <i>/101</i>
        <span className={`ok-meter-pairs ${pairReady ? 'is-ready' : ''}`}>Çift <b>{pairs}</b>/5</span>
      </span>
      <span className="ok-meter-bar"><i style={{ width: `${pct}%` }} /></span>
      {(best > points && best >= 101 && !ready) || (bestPairs >= 5 && !pairReady && !ready) ? (
        <span className="ok-meter-tip">Elinde {best >= 101 ? `${best} puanlık seri` : `${bestPairs} çift`} var, dizerek aç</span>
      ) : null}
    </div>
  );
}

/* ══════════════════════════ Ana bileşen ══════════════════════════ */
export function OkeyTable({
  state,
  userId,
  userName,
  onAction,
  onNewTable,
  onDissolve,
  busy = false,
  stale = false,
}: {
  state: OkeyPlusState;
  userId: string;
  userName: string;
  onAction: (action: OkeyPlusAction) => Promise<unknown> | void;
  onNewTable?: () => void;
  onDissolve?: () => void;
  /** Sunucuya giden bir hamle sürüyor. */
  busy?: boolean;
  /** Kendi elimin en son hali henüz gelmedi. */
  stale?: boolean;
}) {
  const viewer = seatOf(state, userId);
  const seated = viewer >= 0;
  const my = seated ? viewer : 0;
  const playing = state.phase === 'playing';
  const myTurn = playing && state.turn === my && seated;
  const hand = useMemo(() => (seated ? state.hands[my] || [] : []), [state.hands, my, seated]);
  const byId = useMemo(() => new Map(hand.map((t) => [t.id, t])), [hand]);
  const indicator = state.indicator;
  const okey = indicator ? okeyFace(indicator) : null;
  const over = matchOver(state);

  const [slots, setSlots] = useState<Rack>(() => (
    playing && indicator && hand.length > 0 && hand.some((t) => t.n > 0 || t.fake)
      ? packRack(hand, indicator, 'series')
      : Array(RACK_SLOTS).fill(null)
  ));
  const [drag, setDrag] = useState<Drag | null>(null);
  const [overSlot, setOverSlot] = useState<number | null>(null);
  const [overMeld, setOverMeld] = useState<string | null>(null);
  const [overDiscard, setOverDiscard] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [board, setBoard] = useState(false);
  const [menu, setMenu] = useState(false);
  const [hist, setHist] = useState<number | null>(null);
  const [ask, setAsk] = useState<'reset' | 'end' | 'leave' | 'dissolve' | 'risky' | null>(null);
  const [countdown, setCountdown] = useState(NEXT_HAND_SECONDS);
  const [muted, setMutedState] = useState(() => isMuted());
  const [flights, setFlights] = useState<Flight[]>([]);
  const [landing, setLanding] = useState<Set<string>>(() => new Set());
  const [banners, setBanners] = useState<Banner[]>([]);
  const [floats, setFloats] = useState<Float[]>([]);
  const [fresh, setFresh] = useState<{ melds: Set<string>; tiles: Set<string> }>(() => ({ melds: new Set(), tiles: new Set() }));
  const [dealing, setDealing] = useState(false);
  const [resultKey, setResultKey] = useState<string | null>(null);

  const handKey = hand.map((t) => t.id).sort().join(',');
  const concealed = hand.length > 0 && hand.every((t) => !t.fake && t.n === 0);
  const realHand = hand.length > 0 && !concealed;
  const dealRef = useRef<number | null>(null);
  const handRef = useRef(hand);
  const pendingThrow = useRef<string | null>(null);
  const throwRef = useRef<(tileId: string) => void>(() => {});
  const drawnRef = useRef(state.lastDrawnId);
  const drawSlotRef = useRef<number | null>(null);
  const draggedDraw = useRef(false);
  const suppressDeckClick = useRef(false);
  const [pendingDraw, setPendingDraw] = useState<number | null>(null);
  const [peek, setPeek] = useState<Set<string>>(() => new Set());
  const peekTimers = useRef<Map<string, number>>(new Map());
  const timers = useRef<number[]>([]);
  useEffect(() => {
    handRef.current = hand;
  }, [hand]);
  useEffect(() => {
    const peeks = peekTimers.current;
    const all = timers.current;
    return () => {
      peeks.forEach((t) => window.clearTimeout(t));
      all.forEach((t) => window.clearTimeout(t));
    };
  }, []);
  const later = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timers.current = timers.current.filter((t) => t !== id);
      fn();
    }, ms);
    timers.current.push(id);
  }, []);

  const peekRef = useRef(peek);
  useEffect(() => {
    peekRef.current = peek;
  }, [peek]);
  const peekOkey = (id: string) => {
    const old = peekTimers.current.get(id);
    if (old) window.clearTimeout(old);
    peekTimers.current.delete(id);
    const drop = () => setPeek((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    if (peekRef.current.has(id)) {
      drop();
      return;
    }
    setPeek((prev) => new Set(prev).add(id));
    peekTimers.current.set(id, window.setTimeout(() => {
      peekTimers.current.delete(id);
      drop();
    }, 2000));
  };

  const takePileRef = useRef<HTMLDivElement>(null);
  const deckRef = useRef<HTMLButtonElement>(null);

  /* ── Uçuşlar: taş bir yerden ötekine kayar ── */
  const endFlight = useCallback((key: string, quiet?: string) => {
    setFlights((list) => list.filter((f) => f.key !== key));
    if (quiet) {
      setLanding((prev) => {
        if (!prev.has(quiet)) return prev;
        const next = new Set(prev);
        next.delete(quiet);
        return next;
      });
    }
  }, []);
  const launch = useCallback((
    tile: Tile,
    from: DOMRect,
    to: DOMRect,
    opts: { closed?: boolean; delay?: number; quiet?: string; width?: number } = {},
  ) => {
    const w = opts.width ?? Math.min(from.width, to.width);
    const h = w * 1.36;
    const key = `${tile.id}-${Math.random().toString(36).slice(2, 8)}`;
    const delay = opts.delay ?? 0;
    const flight: Flight = {
      key,
      tile,
      closed: !!opts.closed,
      x: from.left + from.width / 2 - w / 2,
      y: from.top + from.height / 2 - h / 2,
      w,
      dx: to.left + to.width / 2 - (from.left + from.width / 2),
      dy: to.top + to.height / 2 - (from.top + from.height / 2),
      delay,
      quiet: opts.quiet,
    };
    setFlights((list) => [...list.slice(-12), flight]);
    if (opts.quiet) setLanding((prev) => new Set(prev).add(opts.quiet!));
    // Sekme arka plandaysa animasyon bitişi gelmeyebilir: taş görünmez kalmasın.
    later(() => endFlight(key, opts.quiet), delay + FLY_MS + 400);
  }, [later, endFlight]);

  const pileStackRect = (seat: number) => (
    document.querySelector(`[data-pile="${seat}"] .ok-pile-stack`)?.getBoundingClientRect() ?? null
  );
  const plateRect = (seat: number) => document.querySelector(`[data-plate="${seat}"]`)?.getBoundingClientRect() ?? null;

  /* ── Istakayı elle eşitle ── */
  useEffect(() => {
    if (!playing || !indicator) return;
    const frame = window.requestAnimationFrame(() => {
      if (!realHand) {
        setSlots(Array(RACK_SLOTS).fill(null));
        return;
      }
      const dealId = state.dealId ?? 0;
      if (dealRef.current !== dealId) {
        const first = dealRef.current === null;
        dealRef.current = dealId;
        setPicked(null);
        setSlots(packRack(hand, indicator, 'series'));
        if (!first || state.discard.length === 0) {
          setDealing(true);
          later(() => setDealing(false), 1400);
        }
        return;
      }
      setSlots((prev) => {
        let next = syncRack(prev, hand, indicator);
        const slot = drawSlotRef.current;
        const drawn = state.lastDrawnId;
        if (slot != null && drawn && hand.some((t) => t.id === drawn)) {
          drawSlotRef.current = null;
          const from = next.indexOf(drawn);
          if (from >= 0 && from !== slot) next = moveOnRack(next, from, slot);
        }
        return next;
      });
      if (drawSlotRef.current == null) setPendingDraw(null);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [handKey, state.dealId, state.lastDrawnId, hand, indicator, playing, realHand, state.discard.length, later]);

  /* ── El sonu: kısa bekleme, sonra puan tablosu ve geri sayım ── */
  const finishKey = state.phase === 'finished' ? `${state.dealId ?? 0}-${state.handNo}` : null;
  const mountedFinished = useRef(state.phase === 'finished');
  useEffect(() => {
    if (!finishKey) return;
    const wait = mountedFinished.current ? 0 : RESULT_DELAY_MS;
    mountedFinished.current = false;
    const id = window.setTimeout(() => setResultKey(finishKey), wait);
    return () => window.clearTimeout(id);
  }, [finishKey]);
  const showResult = !!finishKey && resultKey === finishKey;

  useEffect(() => {
    if (!showResult || over) return;
    const frame = window.requestAnimationFrame(() => setCountdown(NEXT_HAND_SECONDS));
    const id = window.setInterval(() => setCountdown((c) => c - 1), 1000);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearInterval(id);
    };
  }, [showResult, state.handNo, over]);
  // Geri sayım bitince yeni el bir kez istenir; her saniye (ve her çizimde) yeniden gönderilmez.
  const autoNextSent = useRef<string | null>(null);
  useEffect(() => {
    if (!showResult || state.phase !== 'finished' || over || !seated || countdown > 0) return;
    if (!finishKey || autoNextSent.current === finishKey) return;
    autoNextSent.current = finishKey;
    void onAction({ type: 'nextHand' });
  }, [countdown, showResult, state.phase, over, seated, onAction, finishKey]);

  // Sıra bana doğru gidiyor: benden önce oynayan solumda (atığını alırım), sonraki sağımda.
  const seatAt = (offset: number) => (my + offset) % 4;
  const left = seatAt(1);
  const across = seatAt(2);
  const right = seatAt(3);

  /* ── Durumlar arası fark: rakiplerin hamlelerini canlandır ── */
  const prevRef = useRef<OkeyPlusState | null>(null);
  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = state;
    if (!prev || prev.version >= state.version) return;
    const frame = window.requestAnimationFrame(() => {
      if ((prev.dealId ?? 0) !== (state.dealId ?? 0)) {
        if (state.phase === 'playing') {
          sfx.draw();
          if (seated && state.turn === my) later(() => sfx.turn(), 500);
        }
        return;
      }
      if (prev.phase === 'lobby' || !state.indicator) return;
      const isMe = (s: number) => seated && s === my;
      const name = (s: number) => state.seats[s]?.name ?? 'Oyuncu';
      const actor = prev.turn;
      const newBanners: Banner[] = [];
      const newFloats: Float[] = [];
      const freshMelds = new Set<string>();
      const freshTiles = new Set<string>();
      const stamp = `${state.version}`;

      // Çekiş: yerden ya da önceki oyuncunun atığından
      const prevTop = prev.discard[prev.discard.length - 1];
      const nowIds = new Set(state.discard.map((t) => t.id));
      const taken = prevTop && !nowIds.has(prevTop.id) ? prevTop : null;
      const drew = prev.pile.length > state.pile.length;
      let delay = 0;
      if (!isMe(actor) && (taken || drew)) {
        const to = plateRect(actor);
        const fromPile = taken ? pileStackRect(prev.discardBy?.[prev.discard.length - 1] ?? (actor + 1) % 4) : null;
        const from = taken ? fromPile : deckRef.current?.getBoundingClientRect() ?? null;
        const size = pileStackRect(actor)?.width ?? 28;
        if (from && to) {
          launch(taken ?? DECK_BACK, from, to, { closed: !taken, width: size });
          sfx.draw();
          delay = 360;
        }
        if (taken) newFloats.push({ key: `t${stamp}`, seat: actor, text: 'Yerden aldı', tone: 'info' });
      }

      // Açılış, yeni per, işleme
      for (let s = 0; s < 4; s++) {
        const before = new Map((prev.table[s] ?? []).map((m) => [m.id, m]));
        const added = (state.table[s] ?? []).filter((m) => !before.has(m.id));
        added.forEach((m) => freshMelds.add(m.id));
        if (!prev.opened[s] && state.opened[s]) {
          const pairs = state.openMode[s] === 'pairs';
          const pts = state.openPoints?.[s] ?? 0;
          newBanners.push({
            key: `o${stamp}-${s}`,
            title: `${isMe(s) ? 'ELİNİ AÇTIN' : `${shortName(name(s))} ELİNİ AÇTI`}`,
            sub: pairs ? `${pts} çift` : `${pts} puan`,
            tone: 'open',
          });
          sfx.open();
        } else if (added.length) {
          const pairs = state.openMode[s] === 'pairs';
          newFloats.push({ key: `m${stamp}-${s}`, seat: s, text: pairs ? `+${added.length} çift` : added.length > 1 ? `+${added.length} per` : '+1 per', tone: 'good' });
          sfx.attach();
        }
        for (const m of state.table[s] ?? []) {
          const old = before.get(m.id);
          if (!old) continue;
          const had = new Set(old.tiles.map((t) => t.id));
          const extra = m.tiles.filter((t) => !had.has(t.id));
          if (extra.length) {
            extra.forEach((t) => freshTiles.add(t.id));
            const okeyTaken = old.tiles.length === m.tiles.length;
            newFloats.push({ key: `a${stamp}-${m.id}`, seat: actor, text: okeyTaken ? 'Okeyi aldı' : 'İşledi', tone: 'good' });
            sfx.attach();
          }
        }
      }

      // Atış: plakadan oyuncunun yığınına
      const prevIds = new Set(prev.discard.map((t) => t.id));
      state.discard.forEach((t, i) => {
        if (prevIds.has(t.id)) return;
        const by = state.discardBy?.[i];
        if (by == null || isMe(by)) return;
        const from = plateRect(by);
        const to = pileStackRect(by);
        if (from && to) {
          launch(t, from, to, { delay, quiet: t.id, width: to.width });
          sfx.drop(delay / 1000 + FLY_MS / 1000 - 0.08);
        }
      });

      // Cezalar
      const finishedNow = prev.phase === 'playing' && state.phase === 'finished';
      const notesNow = finishedNow ? state.result?.notes : state.penaltyNotes;
      for (let s = 0; s < 4; s++) {
        const was = prev.penaltyNotes?.[s]?.length ?? 0;
        const now = notesNow?.[s] ?? [];
        if (now.length > was) {
          const reason = now[now.length - 1];
          newFloats.push({ key: `f${stamp}-${s}`, seat: s, text: `+101 ${reason}`, tone: 'bad' });
          if (isMe(s)) newBanners.push({ key: `fb${stamp}`, title: '+101 CEZA', sub: reason, tone: 'fine' });
          sfx.fine();
        }
      }

      // El sonu
      if (finishedNow && state.result) {
        const r = state.result;
        if (r.winner !== null) {
          const tags = [r.okeyOut ? 'okeyle' : '', r.elden ? 'elden' : '', r.pairsOut ? 'çiftten' : ''].filter(Boolean);
          newBanners.push({
            key: `w${stamp}`,
            title: isMe(r.winner) ? 'BİTİRDİN!' : `${shortName(name(r.winner))} BİTİRDİ`,
            sub: tags.length ? `${tags.join(' · ')} · ${signed(r.add[r.winner])}` : signed(r.add[r.winner]),
            tone: 'win',
          });
          later(() => sfx.win(), delay + FLY_MS);
        } else {
          newBanners.push({ key: `w${stamp}`, title: 'YER BİTTİ', sub: 'El kimse bitirmeden kapandı', tone: 'info' });
        }
      } else if (state.phase === 'playing' && seated && state.turn === my && prev.turn !== my) {
        later(() => sfx.turn(), delay + 120);
      }

      if (freshMelds.size || freshTiles.size) {
        setFresh({ melds: freshMelds, tiles: freshTiles });
        later(() => setFresh((cur) => (cur.melds === freshMelds ? { melds: new Set(), tiles: new Set() } : cur)), 2600);
      }
      if (newFloats.length) {
        setFloats((list) => [...list.filter((f) => !newFloats.some((n) => n.seat === f.seat)), ...newFloats]);
        later(() => setFloats((list) => list.filter((f) => !newFloats.includes(f))), 2200);
      }
      if (newBanners.length) {
        setBanners((list) => [...list, ...newBanners].slice(-3));
        newBanners.forEach((b, i) => later(() => setBanners((list) => list.filter((x) => x.key !== b.key)), 2400 + i * 900));
      }
    });
    return () => window.cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const islekIds = useMemo(() => {
    const ids = new Set<string>();
    if (!indicator || !realHand) return ids;
    for (const tile of hand) {
      if (islekTile(state, tile)) ids.add(tile.id);
    }
    return ids;
  }, [hand, indicator, realHand, state]);

  const rackSets = useMemo(() => (indicator ? rackGroups(slots, hand) : []), [indicator, slots, hand]);
  const opened = !!state.opened[my];
  const notOpened = !opened;
  const canPlay = myTurn && state.mustDiscard && !stale;
  const held = seated && myTurn ? heldTakenTile(state, my) : null;
  const mustUseTaken = canPlay && !!held;
  const thrown = state.discard[state.discard.length - 1];
  const takeUseful = myTurn && !state.mustDiscard && !!thrown && realHand && canTakeDiscard(state, my);
  const canTake = myTurn && !state.mustDiscard && !!thrown && !busy && !stale && (opened ? takeUseful : true);
  const canDraw = myTurn && !state.mustDiscard && state.pile.length > 0 && !busy && !stale;

  /* ── Açma ve per planları: önce ıstakadaki dizilim, olmazsa en iyi dizilim ── */
  const plans = useMemo(() => {
    const none = { open: null as OpenPlan | null, meld: null as Tile[][] | null, rackPts: 0, rackPairs: 0, bestPts: 0, bestPairs: 0 };
    if (!indicator || !realHand) return none;
    const series = rackSets.filter((g) => g.length >= 3 && (isValidSet(g, indicator) || isValidRun(g, indicator)));
    const pairs = rackSets.filter((g) => g.length === 2 && isValidPair(g, indicator));
    const rackPts = groupsPoints(series, indicator);
    const bestPts = solveHand(hand, indicator)?.points ?? 0;
    const bestPairs = solvePairs(hand, indicator).length;
    const covers = (g: Tile[][]) => !held || g.some((x) => x.some((t) => t.id === held.id));
    const fit = (groups: Tile[][], mode: 'series' | 'pairs', need: boolean) => {
      if (!groups.length) return null;
      const g = leaveOne(groups, hand.length, indicator, mode, need);
      if (!g || !g.length) return null;
      if (need && !canOpen(g, indicator, mode)) return null;
      if (!need && !g.every((x) => (mode === 'pairs'
        ? x.length === 2 && isValidPair(x, indicator)
        : x.length >= 3 && (isValidSet(x, indicator) || isValidRun(x, indicator))))) return null;
      return covers(g) ? g : null;
    };
    const plan = (groups: Tile[][] | null, mode: 'series' | 'pairs', auto: boolean): OpenPlan | null => (
      groups ? { mode, groups, auto, points: mode === 'pairs' ? groups.length : groupsPoints(groups, indicator) } : null
    );
    let open: OpenPlan | null = null;
    if (canPlay && notOpened) {
      open = plan(fit(series, 'series', true), 'series', false)
        ?? plan(fit(pairs, 'pairs', true), 'pairs', false)
        ?? plan(fit(autoOpenGroups(state, my, 'series').groups, 'series', true), 'series', true)
        ?? plan(fit(autoOpenGroups(state, my, 'pairs').groups, 'pairs', true), 'pairs', true);
    }
    let meld: Tile[][] | null = null;
    if (canPlay && opened) {
      const mode = state.openMode[my] === 'pairs' ? 'pairs' : 'series';
      meld = fit(mode === 'pairs' ? pairs : series, mode, false) ?? fit(autoMeldGroups(state, my), mode, false);
    }
    return { open, meld, rackPts, rackPairs: pairs.length, bestPts, bestPairs };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indicator, realHand, rackSets, hand, held, canPlay, notOpened, opened, my, state.version, state.openMode]);

  const attachHit = canPlay && opened ? (findSwap(state, my) ?? findAttach(state, my)) : null;

  const dropOnMeld = (owner: number, meldId: string, tileId: string) => {
    if (!canPlay || !indicator) return;
    const meld = state.table[owner]?.find((m) => m.id === meldId);
    const tile = byId.get(tileId);
    if (!meld || !tile) return;
    if (!attachToMeld(meld, tile, indicator) && swapWildInMeld(meld, tile, indicator)) {
      void onAction({ type: 'swap', meldOwner: owner, meldId, tileId });
    } else {
      void onAction({ type: 'attach', meldOwner: owner, meldId, tileId });
    }
  };

  const throwTile = (tileId: string) => {
    if (!canPlay || !indicator) return;
    // Yerden alınan taş elde dururken başka taş atılamaz: taşı boşuna uçurup geri getirmek yerine baştan söyle.
    // Açmamışken alınan taşı atmak da +101 yazar ve desteden çekme hakkını yakar; "geri bırak" daha iyidir.
    if (held && !(tileId === held.id && hand.length === 1)) {
      setPicked(null);
      toast.error(opened
        ? 'Aldığın taşı işle ya da yeni perde kullan. Kullanamıyorsan “Taşı geri bırak”.'
        : plans.open ? 'Aldığın taşla önce elini aç.' : 'Bu taşla açamıyorsun. “Taşı geri bırak” (+101).');
      return;
    }
    const tile = byId.get(tileId);
    const fromEl = document.querySelector(`[data-tile="${CSS.escape(tileId)}"] .ok-tile`) ?? document.querySelector(`[data-tile="${CSS.escape(tileId)}"]`);
    const toRect = pileStackRect(my);
    if (tile && fromEl && toRect) {
      launch(tile, fromEl.getBoundingClientRect(), toRect, {
        quiet: tile.id,
        width: fromEl.getBoundingClientRect().width,
        closed: false,
      });
    }
    sfx.drop(FLY_MS / 1000 - 0.1);
    setSlots((prev) => prev.map((id) => (id === tileId ? null : id)));
    setPicked(null);
    pendingThrow.current = tileId;
    void Promise.resolve(onAction({ type: 'discard', tileId })).then(() => {
      requestAnimationFrame(() => {
        const still = handRef.current.some((t) => t.id === tileId);
        if (pendingThrow.current === tileId && still && indicator) {
          setSlots((prev) => syncRack(prev, handRef.current, indicator));
        }
        if (pendingThrow.current === tileId) pendingThrow.current = null;
      });
    });
  };

  // Çektiğim taş: desteden ya da soldaki yığından ıstakaya uçar.
  useLayoutEffect(() => {
    const id = state.lastDrawnId;
    if (!id || id === drawnRef.current) {
      drawnRef.current = id;
      return;
    }
    const tile = hand.find((t) => t.id === id);
    const to = document.querySelector(`[data-tile="${CSS.escape(id)}"]`);
    if (!tile || !to) return;
    drawnRef.current = id;
    if (draggedDraw.current) {
      draggedDraw.current = false;
      return;
    }
    const from = state.drewFromDiscard ? takePileRef.current?.querySelector('.ok-pile-stack') : deckRef.current;
    if (!from) return;
    const frame = window.requestAnimationFrame(() => {
      const toRect = to.getBoundingClientRect();
      launch(tile, from.getBoundingClientRect(), toRect, {
        quiet: tile.id,
        width: toRect.width / 1.08,
        closed: !!indicator && isWild(tile, okeyFace(indicator)),
      });
      sfx.draw(FLY_MS / 1000 - 0.1);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [state.lastDrawnId, handKey, slots, hand, state.drewFromDiscard, indicator, launch]);

  const clickSlot = (idx: number) => {
    const clicked = slots[idx];
    if (picked) {
      if (picked === clicked) {
        if (canPlay) throwTile(picked);
        else setPicked(null);
        return;
      }
      const from = slots.indexOf(picked);
      if (from >= 0) {
        setSlots((prev) => moveOnRack(prev, from, idx));
        sfx.slide();
      }
      setPicked(null);
      return;
    }
    if (clicked) setPicked(clicked);
  };

  const takeDiscard = () => {
    if (!canTake) return;
    if (!opened && !takeUseful) {
      setAsk('risky');
      return;
    }
    void onAction({ type: 'takeDiscard' });
  };

  /* ── Sürükle bırak ── */
  const armRef = useRef<(Drag & { sx: number; sy: number; moved: boolean; overSlot: number | null; overMeld: string | null; overDiscard: boolean; raf: number }) | null>(null);
  const ghostRef = useRef<HTMLDivElement | null>(null);
  const actionRef = useRef(onAction);
  const ctxRef = useRef({ canPlay, canTake, canDraw, dropOnMeld, takeDiscard });
  useEffect(() => {
    actionRef.current = onAction;
    throwRef.current = throwTile;
    ctxRef.current = { canPlay, canTake, canDraw, dropOnMeld, takeDiscard };
  });

  const arm = (tileId: string, from: Drag['from'], e: React.PointerEvent) => {
    if (e.button !== 0) return;
    sfx.unlock();
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    armRef.current = {
      tileId, from, x: e.clientX, y: e.clientY,
      ox: e.clientX - rect.left, oy: e.clientY - rect.top, w: rect.width, h: rect.height,
      sx: e.clientX, sy: e.clientY, moved: false, overSlot: null, overMeld: null, overDiscard: false, raf: 0,
    };
  };

  useEffect(() => {
    const hit = (x: number, y: number) => document.elementFromPoint(x, y);
    const move = (e: PointerEvent) => {
      const a = armRef.current;
      if (!a) return;
      if (!a.moved && (e.clientX - a.sx) ** 2 + (e.clientY - a.sy) ** 2 < 36) return;
      a.x = e.clientX - a.ox;
      a.y = e.clientY - a.oy;
      if (!a.moved) {
        a.moved = true;
        setDrag({ tileId: a.tileId, from: a.from, x: a.x, y: a.y, ox: a.ox, oy: a.oy, w: a.w, h: a.h });
      }
      const ghost = ghostRef.current;
      if (ghost) ghost.style.transform = `translate3d(${a.x}px, ${a.y}px, 0)`;
      if (a.raf) return;
      a.raf = requestAnimationFrame(() => {
        a.raf = 0;
        const el = hit(a.x + a.ox, a.y + a.oy);
        const slotRaw = (el?.closest?.('[data-drop="slot"]') as HTMLElement | null)?.dataset.slot;
        const slot = slotRaw !== undefined ? Number(slotRaw) : null;
        const meld = (el?.closest?.('[data-drop="meld"]') as HTMLElement | null)?.dataset.meld ?? null;
        if (slot !== a.overSlot) {
          a.overSlot = slot;
          setOverSlot(slot);
        }
        if (meld !== a.overMeld) {
          a.overMeld = meld;
          setOverMeld(meld);
        }
        const onDiscard = !!el?.closest?.('[data-drop="discard"]');
        if (onDiscard !== a.overDiscard) {
          a.overDiscard = onDiscard;
          setOverDiscard(onDiscard);
        }
      });
    };
    const up = (e: PointerEvent) => {
      const a = armRef.current;
      if (a?.raf) cancelAnimationFrame(a.raf);
      armRef.current = null;
      setOverSlot(null);
      setOverMeld(null);
      setOverDiscard(false);
      setDrag(null);
      if (!a?.moved) return;
      const zone = hit(e.clientX, e.clientY)?.closest?.('[data-drop]') as HTMLElement | null;
      if (!zone) return;
      const kind = zone.dataset.drop;
      const ctx = ctxRef.current;
      if (a.from === 'deck') {
        suppressDeckClick.current = true;
        if (kind === 'slot' && ctx.canDraw) {
          const to = Number(zone.dataset.slot);
          if (Number.isFinite(to)) {
            drawSlotRef.current = to;
            draggedDraw.current = true;
            setPendingDraw(to);
            sfx.draw();
            const before = new Set(handRef.current.map((t) => t.id));
            void Promise.resolve(actionRef.current({ type: 'drawPile' })).then(() => {
              window.setTimeout(() => {
                const arrived = handRef.current.some((t) => !before.has(t.id));
                if (!arrived) {
                  drawSlotRef.current = null;
                  draggedDraw.current = false;
                  setPendingDraw(null);
                }
              }, 500);
            });
          }
        }
        return;
      }
      if (kind === 'slot') {
        if (a.from === 'discard') {
          ctx.takeDiscard();
          return;
        }
        const to = Number(zone.dataset.slot);
        if (Number.isFinite(to)) {
          setSlots((prev) => moveOnRack(prev, a.from as number, to));
          sfx.slide();
        }
        return;
      }
      if (a.from === 'discard') return;
      if (kind === 'discard') {
        if (ctx.canPlay) throwRef.current(a.tileId);
      } else if (kind === 'meld') {
        ctx.dropOnMeld(Number(zone.dataset.owner), zone.dataset.meld || '', a.tileId);
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, []);

  useLayoutEffect(() => {
    const a = armRef.current;
    const ghost = ghostRef.current;
    if (!drag || !a || !ghost) return;
    ghost.style.transform = `translate3d(${a.x}px, ${a.y}px, 0)`;
  }, [drag]);

  const openHand = () => {
    const plan = plans.open;
    if (!plan || !indicator) return;
    if (plan.auto) {
      // Istaka açılan perleri göstersin: önce otomatik diz, sonra aç.
      setSlots(packRack(hand, indicator, plan.mode));
    }
    void onAction({ type: 'open', groups: plan.groups });
  };

  const layMelds = () => {
    if (plans.meld) void onAction({ type: 'meld', groups: plans.meld });
  };

  const sortRack = (mode: 'series' | 'pairs') => {
    if (indicator) setSlots(packRack(hand, indicator, mode));
    setPicked(null);
    sfx.slide();
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    setMutedState(next);
    if (!next) sfx.unlock();
  };

  const dragTile = !drag ? null : drag.from === 'deck' ? DECK_BACK : drag.from === 'discard' ? thrown : byId.get(drag.tileId);
  const turnName = state.seats[state.turn]?.name ?? 'Oyuncu';
  const pickedTile = picked ? byId.get(picked) : undefined;
  const pickedFine = !!pickedTile && hand.length > 1 && !!indicator && (
    isWild(pickedTile, okeyFace(indicator)) || islekTile(state, pickedTile)
  );
  const lastTile = canPlay && hand.length === 1;

  // Seçili taşın işlenebileceği perler parlasın
  const readyMelds = useMemo(() => {
    const ids = new Set<string>();
    if (!indicator || !canPlay || !opened) return ids;
    const tile = drag && typeof drag.from === 'number' ? byId.get(drag.tileId) : pickedTile;
    if (!tile || hand.length <= 1) return ids;
    for (const row of state.table) {
      for (const m of row) {
        if (attachToMeld(m, tile, indicator) || swapWildInMeld(m, tile, indicator)) ids.add(m.id);
      }
    }
    return ids;
  }, [indicator, canPlay, opened, drag, byId, pickedTile, hand.length, state.table]);

  const hint = (() => {
    if (!playing) return state.lastText;
    if (!seated) return 'İzliyorsun. Bir botun yerine oturarak oyuna katılabilirsin.';
    if (hand.length === 0 || concealed) return 'Elin açılıyor…';
    if (stale) return 'Elin güncelleniyor…';
    if (state.seats[my]?.auto) return 'Süren doldu, yerine bot oynuyor. Bir hamle yaptığında kontrol sana geçer.';
    if (!myTurn) return `${turnName} oynuyor…`;
    if (!state.mustDiscard) {
      if (!thrown) return 'Desteden taş çek.';
      if (opened) return takeUseful ? 'Desteden çek ya da soldaki taşı al: işine yarıyor.' : 'Desteden taş çek.';
      return takeUseful
        ? 'Soldaki taşla elini açabilirsin! Al ve aç, ya da desteden çek.'
        : 'Desteden çek. Soldaki taşı alırsan o el açman gerekir.';
    }
    if (mustUseTaken && lastTile) return 'Son taşını at, eli bitir!';
    if (mustUseTaken) {
      return opened
        ? 'Aldığın taşı işle ya da yeni perde kullan.'
        : plans.open ? 'Aldığın taşla elini aç.' : 'Bu taşla açamıyorsun. Geri bırak (+101).';
    }
    if (lastTile) return 'Son taşını at, eli bitir!';
    if (plans.open) return plans.open.auto ? 'Elini açabilirsin! EL AÇ, perlerini otomatik dizer.' : 'Elini açabilirsin!';
    if (pickedFine) return 'Bu taşı atarsan +101 ceza yazılır.';
    if (attachHit) return 'İşlenecek taşın var. İŞLE ya da taşı pere sürükle.';
    if (picked) return 'Seçili taşa tekrar dokun ya da atış yığınına bırak.';
    return 'Bir taş seç ve at.';
  })();

  /* Atış yığınları: her oyuncunun attığı ve alınmamış taşlar */
  const dBy = state.discardBy ?? [];
  const trailOf = (seat: number) => {
    if (dBy.length !== state.discard.length) return seat === left ? state.discard : [];
    return state.discard.filter((_, i) => dBy[i] === seat);
  };

  const lanes = [my, right, across, left].map((seat) => ({ seat, melds: state.table[seat] ?? [] }));
  const result = state.result;
  const histTiles = hist === null ? [] : trailOf(hist);
  const bots = state.seats.filter((s) => s.type === 'bot');

  const seatProps = (seat: number) => {
    const didOpen = state.opened[seat] === true;
    return {
      seat,
      player: state.seats[seat],
      active: playing && state.turn === seat,
      count: playing && !(seated && seat === my) ? state.hands[seat]?.length ?? 0 : 0,
      total: state.totals[seat] ?? 0,
      openAt: didOpen ? (state.openPoints?.[seat] ?? 0) : 0,
      opened: didOpen,
      mode: didOpen ? state.openMode[seat] : null,
      deadline: state.turnDeadline,
      float: [...floats].reverse().find((f) => f.seat === seat),
      onSit: !seated && state.seats[seat]?.type === 'bot'
        ? () => void onAction({ type: 'sit', name: userName, seat })
        : undefined,
    };
  };

  const renderRow = (from: number, to: number) => slots.slice(from, to).map((id, i) => {
    const idx = from + i;
    const tile = id ? byId.get(id) : null;
    return (
      <div
        key={idx}
        className={`ok-slot ${tile ? 'has-tile' : ''} ${overSlot === idx ? 'is-over' : ''} ${id && landing.has(id) ? 'is-quiet' : ''}`}
        data-drop="slot"
        data-slot={idx}
        data-tile={id || undefined}
        style={{ '--i': idx } as React.CSSProperties}
        onClick={(e) => {
          sfx.unlock();
          if (e.detail === 2 && tile && indicator && isWild(tile, okeyFace(indicator))) {
            peekOkey(tile.id);
            return;
          }
          clickSlot(idx);
        }}
      >
        {tile ? (
          <OkeyTile
            tile={tile}
            indicator={indicator}
            selected={!!id && picked === id}
            dim={drag?.from === idx}
            playable={islekIds.has(tile.id)}
            fresh={tile.id === state.lastDrawnId}
            closed={!!indicator && isWild(tile, okeyFace(indicator))}
            peek={!!id && peek.has(id)}
            onPointerDown={(e) => arm(tile.id, idx, e)}
          />
        ) : pendingDraw === idx ? (
          <OkeyTile tile={DECK_BACK} indicator={indicator} closed decorative />
        ) : null}
      </div>
    );
  });

  const banner = banners[0];
  const discardTone: 'put' | 'finish' | undefined = canPlay ? (lastTile ? 'finish' : 'put') : undefined;

  return (
    <div className="ok-root" onPointerDown={() => sfx.unlock()}>
      {flights.map((f) => (
        <div
          key={f.key}
          className="ok-flight"
          style={{
            left: f.x,
            top: f.y,
            width: f.w,
            height: f.w * 1.36,
            fontSize: f.w,
            animationDelay: `${f.delay}ms`,
            ['--dx' as string]: `${f.dx}px`,
            ['--dy' as string]: `${f.dy}px`,
          }}
          onAnimationEnd={() => endFlight(f.key, f.quiet)}
        >
          <OkeyTile
            tile={f.tile}
            indicator={indicator}
            decorative
            closed={f.closed}
          />
        </div>
      ))}
      <header className="ok-top">
        <div className="ok-top-left">
          <span className="ok-brand">101Kule</span>
          <div className="ok-handside">
            <span className="ok-chip ok-chip-hand">{state.handNo || 1}/{state.handLimit || 11} El</span>
            <button type="button" className="ok-chip ok-chip-book" onClick={() => setBoard(true)}>Yazboz</button>
          </div>
        </div>
        {playing && (
          <TurnClock
            name={state.seats[state.turn]?.name || 'Oyuncu'}
            mine={myTurn}
            deadline={state.turnDeadline}
            total={turnLimit(state.seats[state.turn])}
          />
        )}
        <div className="ok-top-right">
          <span className="ok-chip">Tek</span>
          <span className="ok-chip green">Okey ×2</span>
          <span className="ok-chip red">Katlamasız</span>
          <button type="button" className="ok-tool" onClick={toggleMute} aria-pressed={muted} title={muted ? 'Sesi aç' : 'Sesi kapat'}>
            {muted ? 'Ses kapalı' : 'Ses'}
          </button>
          <button type="button" className="ok-tool" onClick={() => setBoard(true)}>Puan</button>
          {seated && (
            <div className="ok-menu">
              <button type="button" className="ok-tool strong" aria-expanded={menu} onClick={() => setMenu((v) => !v)}>Masa</button>
              {menu && (
                <div className="ok-menu-pop" role="menu">
                  {state.hostId === userId && (
                    <button type="button" onClick={() => { setMenu(false); setAsk('reset'); }}>Oyunu sıfırla</button>
                  )}
                  {state.hostId === userId && playing && (
                    <button type="button" onClick={() => { setMenu(false); setAsk('end'); }}>Oyunu bitir</button>
                  )}
                  <button type="button" onClick={() => { setMenu(false); setAsk('leave'); }}>Masadan ayrıl</button>
                  {onDissolve && state.hostId === userId && (
                    <button type="button" className="danger" onClick={() => { setMenu(false); setAsk('dissolve'); }}>Masayı dağıt</button>
                  )}
                </div>
              )}
            </div>
          )}
          {over && onNewTable && <button type="button" className="ok-tool strong" onClick={onNewTable}>Yeni masa</button>}
        </div>
      </header>

      {/* ── Sahne ── */}
      <main className="ok-stage">
        <div className="ok-throw-pad tl">
          <Pile
            seat={across}
            tiles={trailOf(across)}
            indicator={indicator}
            quiet={landing}
            onOpen={() => setHist(across)}
            title={`${state.seats[across]?.name} attıkları`}
          />
        </div>
        <div className="ok-side left"><Plate place="left" {...seatProps(left)} /></div>

        <div className="ok-top-plate"><Plate place="across" {...seatProps(across)} /></div>

        <section className="ok-felt">
          <div className="ok-board">
            <div className="ok-board-mark" aria-hidden>101</div>
            <div className="ok-board-cols">
              {lanes.map(({ seat, melds }) => (
                <div key={seat} className={`ok-col ${seat === my && seated ? 'mine' : ''} ${state.opened[seat] ? 'is-open' : ''}`}>
                  <h4>
                    <b>{state.seats[seat]?.name}</b>
                    {state.opened[seat] ? (
                      <small className="ok-col-badge">
                        {state.openMode[seat] === 'pairs' ? `${state.openPoints?.[seat] ?? 0} çift` : `${state.openPoints?.[seat] ?? 0} ile açtı`}
                      </small>
                    ) : (
                      <small>Açmadı</small>
                    )}
                  </h4>
                  <div className="ok-col-melds">
                    {state.opened[seat] === true && melds.map((meld) => (
                      <MeldRow
                        key={meld.id}
                        meld={meld}
                        owner={seat}
                        indicator={indicator}
                        ready={readyMelds.has(meld.id)}
                        hot={overMeld === meld.id && readyMelds.has(meld.id)}
                        fresh={fresh.melds.has(meld.id)}
                        freshTiles={fresh.tiles}
                        onPick={() => { if (picked && canPlay) { dropOnMeld(seat, meld.id, picked); setPicked(null); } }}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <aside className="ok-info">
            <div className="ok-ind">
              <small>Gösterge</small>
              {indicator && <OkeyTile tile={indicator} indicator={indicator} decorative />}
              {okey && <em>Okey: {COLOR_TR[okey.color]} {okey.n}</em>}
            </div>
            <div className={`ok-deck-wrap ${canDraw ? 'is-live' : ''}`}>
              <small>Yer <b>{state.pile.length}</b></small>
              <button
                ref={deckRef}
                type="button"
                className={`ok-deck ${canDraw ? 'is-active' : ''}`}
                disabled={!canDraw}
                onPointerDown={(e) => { if (canDraw) arm('deck', 'deck', e); }}
                onClick={() => {
                  if (suppressDeckClick.current) {
                    suppressDeckClick.current = false;
                    return;
                  }
                  if (canDraw) void onAction({ type: 'drawPile' });
                }}
                title={canDraw ? 'Tıkla ya da ıstakaya sürükle' : 'Yerden çekilen kapalı taşlar'}
              >
                <span className="ok-deck-layer l4" />
                <span className="ok-deck-layer l3" />
                <span className="ok-deck-layer l2" />
                <span className="ok-deck-top" aria-hidden />
                {canDraw && <em>ÇEK</em>}
              </button>
            </div>
          </aside>
          {banner && (
            <div key={banner.key} className={`ok-banner ${banner.tone}`} role="status" aria-live="assertive">
              <b>{banner.title}</b>
              {banner.sub && <span>{banner.sub}</span>}
            </div>
          )}
        </section>

        <div className="ok-throw-pad tr">
          <Pile
            seat={right}
            tiles={trailOf(right)}
            indicator={indicator}
            quiet={landing}
            onOpen={() => setHist(right)}
            title={`${state.seats[right]?.name} attıkları`}
          />
        </div>
        <div className="ok-side right"><Plate place="right" {...seatProps(right)} /></div>
      </main>

      {/* ── Alt: durum + ıstaka ── */}
      <footer className="ok-foot">
        <div className="ok-status">
          <div className="ok-throw-pad bl">
            <Pile
              seat={left}
              pileRef={takePileRef}
              tiles={trailOf(left)}
              indicator={indicator}
              quiet={landing}
              tone={canTake ? (takeUseful ? 'take' : 'risky') : undefined}
              tag={canTake ? (takeUseful ? 'AL' : 'AL?') : undefined}
              dim={drag?.from === 'discard'}
              onTopDown={canTake ? (e) => arm(thrown.id, 'discard', e) : undefined}
              onOpen={() => setHist(left)}
              onClick={takeDiscard}
              title={canTake && !takeUseful && !opened ? 'Bu taşla açamazsan +101 ceza' : 'Soldaki oyuncunun attığı taşlar'}
            />
          </div>
          <div className="ok-status-mid">
            {seated ? (
              <>
                <Plate place="me" {...seatProps(my)} />
                {playing && notOpened && realHand && (
                  <Meter points={plans.rackPts} pairs={plans.rackPairs} best={plans.bestPts} bestPairs={plans.bestPairs} />
                )}
                {plans.open && (
                  <button type="button" className="ok-open-btn" onClick={openHand} disabled={busy}>
                    <b>EL AÇ</b>
                    <small>{plans.open.mode === 'pairs' ? `${plans.open.points} çift` : `${plans.open.points} puan`}{plans.open.auto ? ' · otomatik' : ''}</small>
                  </button>
                )}
                {canPlay && opened && (
                  <>
                    <button type="button" className="ok-mini" disabled={!attachHit || busy} onClick={() => void onAction({ type: 'autoAttach' })} title="İşlenebilen tüm taşları işle">
                      İşle
                    </button>
                    <button type="button" className="ok-mini" disabled={!plans.meld || busy} onClick={layMelds}>
                      {state.openMode[my] === 'pairs' ? 'Çift Aç' : 'Per Aç'}
                    </button>
                  </>
                )}
                <span className={`ok-hint ${myTurn ? 'mine' : ''} ${plans.open || lastTile ? 'go' : ''}`}>{hint}</span>
                {mustUseTaken && hand.length > 1 && (!plans.open || opened) && (
                  <button type="button" className="ok-link" onClick={() => void onAction({ type: 'returnDiscard' })}>
                    Taşı geri bırak{opened ? '' : ' (+101)'}
                  </button>
                )}
              </>
            ) : (
              <div className="ok-watch">
                <Plate place="me" {...seatProps(my)} />
                <span className="ok-watch-eye">İzliyorsun</span>
                {playing && bots.length > 0 ? (
                  <>
                    <button type="button" className="ok-watch-sit" onClick={() => void onAction({ type: 'sit', name: userName, seat: bots[0].seat })}>
                      Hemen otur
                    </button>
                    <span className="ok-hint">ya da istediğin botun plakasındaki Otur&apos;a bas.</span>
                  </>
                ) : (
                  <span className="ok-hint">{playing ? 'Masada boş koltuk yok.' : state.lastText}</span>
                )}
              </div>
            )}
          </div>
          <div className="ok-status-side end">
            <div
              className={`ok-throw-pad br ${canPlay ? 'is-armed' : ''} ${lastTile ? 'is-finish' : ''} ${overDiscard && drag && drag.from !== 'deck' && drag.from !== 'discard' ? 'is-over' : ''}`}
              data-drop="discard"
              onClick={() => { if (picked && canPlay) throwTile(picked); }}
              title="Taşı bu alana bırakarak at"
            >
              <Pile
                seat={my}
                tiles={trailOf(my)}
                indicator={indicator}
                quiet={landing}
                tone={discardTone}
                tag={canPlay ? (lastTile ? 'BİTİR' : 'AT') : undefined}
                onOpen={() => setHist(my)}
                title="Yere atılan taşlar"
              />
            </div>
          </div>
        </div>

        <div className="ok-rack-row">
          <button
            type="button"
            className={`ok-key ${notOpened && playing && plans.bestPairs >= 5 && plans.rackPairs < 5 && plans.rackPts < 101 ? 'is-ready' : ''}`}
            disabled={!seated || !indicator || !realHand}
            onClick={() => sortRack('pairs')}
          >
            <span className="ok-key-ico"><i>5</i><i>5</i></span>
            <b>ÇİFT DİZ</b>
          </button>

          <div className={`ok-rack ${myTurn ? 'is-turn' : ''} ${picked || drag ? 'is-arranging' : ''} ${dealing ? 'is-dealing' : ''}`}>
            <div className="ok-rack-slots">{renderRow(0, ROW_SLOTS)}</div>
            <div className="ok-rack-slots">{renderRow(ROW_SLOTS, RACK_SLOTS)}</div>
          </div>

          <button
            type="button"
            className={`ok-key ${notOpened && playing && plans.bestPts >= 101 && plans.rackPts < 101 ? 'is-ready' : ''}`}
            disabled={!seated || !indicator || !realHand}
            onClick={() => sortRack('series')}
          >
            <span className="ok-key-ico"><i>1</i><i>2</i><i>3</i></span>
            <b>SERİ DİZ</b>
          </button>
        </div>
      </footer>

      {/* ── Bir oyuncunun tüm atışları ── */}
      {hist !== null && (
        <div className="ok-overlay" role="dialog" aria-modal onClick={() => setHist(null)}>
          <div className="ok-modal small" onClick={(e) => e.stopPropagation()}>
            <span className="ok-modal-kicker">Atılan taşlar</span>
            <h2>{state.seats[hist]?.name}</h2>
            <div className="ok-hist">
              {histTiles.length === 0 && <p>Bu elde taş atmadı.</p>}
              {histTiles.map((t) => <OkeyTile key={t.id} tile={t} indicator={indicator} small decorative />)}
            </div>
            <div className="ok-modal-actions">
              <button type="button" className="ok-cta" onClick={() => setHist(null)}>Kapat</button>
            </div>
          </div>
        </div>
      )}

      {showResult && state.phase === 'finished' && result && (
        <div className="ok-overlay" role="dialog" aria-modal>
          <div className="ok-modal sheet ok-result">
            <span className="ok-modal-kicker">{over ? 'Yazboz kapandı' : `${state.handNo}. el bitti`}</span>
            <h2>
              {result.winner !== null
                ? `${state.seats[result.winner]?.name} bitirdi`
                : 'Yer bitti, kimse bitiremedi'}
            </h2>
            {result.winner !== null && (
              <div className="ok-result-tags">
                {result.okeyOut && <span>Okeyle bitti</span>}
                {result.elden && <span>Elden bitti</span>}
                {result.pairsOut && <span>Çiftten bitti</span>}
                {result.mult > 1 && <span className="gold">Puanlar ×{result.mult}</span>}
              </div>
            )}
            <ul className="ok-table">
              <li className="head"><span>Oyuncu</span><span>Bu el</span><span>Toplam</span></li>
              {[0, 1, 2, 3].map((s) => (
                <li key={s} className={`${seated && s === my ? 'me' : ''} ${result.winner === s ? 'best' : ''}`}>
                  <span>
                    {state.seats[s]?.name}
                    <small className="ok-result-why">
                      {result.winner === s
                        ? 'Bitirdi'
                        : !state.opened[s] ? (result.add[s] - (result.fines?.[s] ?? 0) > 0 ? 'Açamadı' : '') : state.opened[s] ? (state.openMode[s] === 'pairs' ? 'Çiftle açtı, kalan ×2' : 'Elde kalan') : ''}
                      {(result.notes?.[s] ?? []).map((n, i) => <em key={i} className="ok-fine"> · {n} +101</em>)}
                    </small>
                  </span>
                  <span>{signed(result.add[s])}</span>
                  <span>{signed(state.totals[s])}</span>
                </li>
              ))}
            </ul>
            {over && <Ranking state={state} />}
            <p className="ok-note">Elde kalan sayılar artı yazılır, elde kalan okey 101. Açamayan 202. Ceza 101. Bitiren −101; okeyle, elden ya da çiftten bitişte puanlar katlanır.</p>
            <div className="ok-modal-actions">
              <button type="button" className="ok-cta ghost" onClick={() => setBoard(true)}>Yazboz</button>
              {seated && (
                <button type="button" className="ok-cta" onClick={() => void onAction({ type: 'nextHand' })}>
                  {over ? 'Yeni oyun başlat' : `Sonraki el (${Math.max(0, countdown)})`}
                </button>
              )}
              {over && onNewTable && <button type="button" className="ok-cta ghost" onClick={onNewTable}>Masalara dön</button>}
            </div>
          </div>
        </div>
      )}

      {ask && (
        <div className="ok-overlay" role="dialog" aria-modal onClick={(e) => { if (e.target === e.currentTarget) setAsk(null); }}>
          <div className="ok-modal small">
            <span className="ok-modal-kicker">{ask === 'risky' ? 'Dikkat' : 'Masa'}</span>
            <h2>
              {ask === 'reset' ? 'Oyunu sıfırla'
                : ask === 'end' ? 'Oyunu bitir'
                  : ask === 'leave' ? 'Masadan ayrıl'
                    : ask === 'risky' ? 'Bu taşla elini açamıyorsun'
                      : 'Masayı dağıt'}
            </h2>
            <p>
              {ask === 'reset' ? 'Puanlar silinir, aynı masada 1. el yeniden başlar.'
                : ask === 'end' ? 'Bu el kapanır ve puanlar yazılır.'
                  : ask === 'leave' ? 'Yerine bot geçer, istersen sonra tekrar oturabilirsin.'
                    : ask === 'risky' ? 'Yerden alınan taş, açılışta kullanılmalıdır. Açamazsan taşı geri bırakırsın ve +101 ceza yazılır.'
                      : 'Masa kapanır ve herkes listeye döner.'}
            </p>
            <div className="ok-modal-actions">
              <button type="button" className="ok-cta ghost" onClick={() => setAsk(null)}>Vazgeç</button>
              <button
                type="button"
                className={`ok-cta ${ask === 'dissolve' || ask === 'risky' ? 'danger' : ''}`}
                onClick={() => {
                  const next = ask;
                  setAsk(null);
                  if (next === 'reset') void onAction({ type: 'reset' });
                  else if (next === 'end') void onAction({ type: 'endMatch' });
                  else if (next === 'risky') void onAction({ type: 'takeDiscard' });
                  else if (next === 'leave') {
                    void onAction({ type: 'leave', userId });
                    onNewTable?.();
                  } else onDissolve?.();
                }}
              >
                {ask === 'reset' ? 'Sıfırla' : ask === 'end' ? 'Bitir' : ask === 'leave' ? 'Ayrıl' : ask === 'risky' ? 'Yine de al' : 'Dağıt'}
              </button>
            </div>
          </div>
        </div>
      )}

      {board && (
        <div className="ok-overlay" role="dialog" aria-modal onClick={(e) => { if (e.target === e.currentTarget) setBoard(false); }}>
          <div className="ok-pad" onClick={(e) => e.stopPropagation()}>
            <div className="ok-pad-spine" aria-hidden />
            <div className="ok-paper">
              <header className="ok-paper-head">
                <span>Yazboz</span>
                <b>{state.handNo || 1}. el</b>
                <em>{state.handLimit || 11} el</em>
              </header>
              <Yazboz state={state} me={my} />
              {over && <Ranking state={state} />}
              <p className="ok-paper-note">Elinde kalan ve cezalar artı yazılır. Bitiren eksi yazar. En düşük toplam birincidir.</p>
              <button type="button" className="ok-paper-close" onClick={() => setBoard(false)}>Kapat</button>
            </div>
          </div>
        </div>
      )}

      {drag && dragTile && typeof document !== 'undefined' && createPortal(
        <div
          ref={ghostRef}
          className="ok-drag"
          style={{ width: drag.w, height: drag.h, '--ok-tile': `${drag.w}px` } as React.CSSProperties}
        >
          <OkeyTile
            tile={dragTile}
            indicator={indicator}
            ghost
            decorative
            closed={drag.from === 'deck' || (!!indicator && isWild(dragTile, okeyFace(indicator)))}
          />
        </div>,
        document.body,
      )}
    </div>
  );
}
