'use client';

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { autoMeldGroups, islekTile, matchOver, seatOf } from '@/lib/games/okeyplus/engine';
import { arrangedMeldPoints, attachToMeld, canOpen, swapWildInMeld } from '@/lib/games/okeyplus/melds';
import { moveOnRack, packRack, rackGroups, RACK_SLOTS, ROW_SLOTS, syncRack, type Rack } from '@/lib/games/okeyplus/rack';
import { isWild, okeyFace, type Tile } from '@/lib/games/okeyplus/tiles';
import type { OkeyPlusAction, OkeyPlusState } from '@/lib/games/okeyplus/types';
import { OkeyTile } from './OkeyTile';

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

const COLOR_TR: Record<string, string> = { yellow: 'Sarı', red: 'Kırmızı', blue: 'Mavi', black: 'Siyah' };
const HUMAN_MS = 20_000;
const BOT_MS = 5_000;
const NEXT_HAND_SECONDS = 10;
const DECK_BACK: Tile = { id: 'deck', fake: false, color: 'red', n: 0 };

/* ── Sıra sayacı ── */
function signed(n: number) {
  return n > 0 ? `+${n}` : `${n}`;
}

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

function TurnClock({ name, mine, deadline, bot }: { name: string; mine: boolean; deadline: number; bot: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(id);
  }, [deadline]);
  const total = bot ? BOT_MS : HUMAN_MS;
  const left = Math.max(0, (deadline || now + total) - now);
  const sec = Math.ceil(left / 1000);
  const pct = Math.min(1, left / total);
  const urgent = sec <= 8;
  const dash = 94;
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
          <circle
            cx="18"
            cy="18"
            r="15"
            style={{ strokeDasharray: `${Math.max(0, pct * dash)} ${dash}` }}
          />
        </svg>
        <em>{sec}</em>
      </span>
    </div>
  );
}

function TurnTimer({ deadline, bot }: { deadline: number; bot: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(id);
  }, []);
  const total = bot ? BOT_MS : HUMAN_MS;
  const left = Math.max(0, (deadline || now + total) - now);
  const pct = Math.min(100, (left / total) * 100);
  return (
    <div className="ok-timer" aria-hidden>
      <i className={pct < 25 ? 'urgent' : ''} style={{ width: `${pct}%` }} />
    </div>
  );
}

/* ── Oyuncu plakası (yanlarda dikey, üstte ve altta yatay) ── */
function Plate({
  player,
  place,
  active,
  handScore,
  openAt,
  opened,
  mode,
  mine,
  deadline,
  onSit,
}: {
  player?: { name: string; type: string; auto?: boolean };
  place: 'left' | 'across' | 'right' | 'me';
  active: boolean;
  handScore: number;
  openAt: number;
  opened: boolean;
  mode: 'series' | 'pairs' | null;
  mine: boolean;
  deadline: number;
  onSit?: () => void;
}) {
  const bot = player?.type === 'bot' || !!player?.auto;
  const name = player?.name || 'Oyuncu';
  return (
    <div className={`ok-plate ${place} ${active ? 'is-turn' : ''} ${onSit ? 'has-sit' : ''}`}>
      <span className={`ok-avatar ${bot ? 'bot' : ''}`}>
        {bot ? (
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden><path d="M12 2a1 1 0 0 1 1 1v2h3a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3h3V3a1 1 0 0 1 1-1zM9 10a1.4 1.4 0 1 0 0 2.8A1.4 1.4 0 0 0 9 10zm6 0a1.4 1.4 0 1 0 0 2.8A1.4 1.4 0 0 0 15 10zm-6 5h6v1.5H9z" /></svg>
        ) : (
          name.slice(0, 1).toUpperCase()
        )}
      </span>
      <span className="ok-plate-name" title={name}>{name}</span>
      <span className="ok-plate-info">
        {place === 'me' && mine && (
          <b className="ok-plate-hand" title="Elindeki perlerin toplamı">{handScore}</b>
        )}
        {place === 'me' && mine && opened && (
          <em title={mode === 'pairs' ? `${openAt} çift ile açtı` : `${openAt} puan ile açtı`}>
            {mode === 'pairs' ? `${openAt} çift` : openAt || 'Açtı'}
          </em>
        )}
      </span>
      {onSit && <button type="button" className="ok-seat-sit" onClick={onSit}>Yerine geç</button>}
      {active && <TurnTimer deadline={deadline} bot={player?.type === 'bot'} />}
    </div>
  );
}

/* ── Köşe atış yığını: oyuncunun attığı taşlar üst üste görünür ── */
function Pile({
  tiles,
  indicator,
  tag,
  tone,
  dim,
  onTopDown,
  onOpen,
  dropZone,
  onClick,
  title,
  className,
  pileRef,
  quietId,
}: {
  tiles: Tile[];
  indicator: Tile | null;
  tag?: string;
  tone?: 'take' | 'put';
  dim?: boolean;
  onTopDown?: (e: React.PointerEvent) => void;
  onOpen?: () => void;
  dropZone?: boolean;
  onClick?: () => void;
  title?: string;
  className?: string;
  pileRef?: React.Ref<HTMLDivElement>;
  quietId?: string | null;
}) {
  const shown = tiles.slice(-4);
  return (
    <div
      ref={pileRef}
      className={`ok-pile ${className ?? ''} ${tone ? `is-${tone}` : ''} ${tiles.length ? '' : 'is-empty'}`}
      data-drop={dropZone ? 'discard' : undefined}
      title={title}
      onClick={onClick}
    >
      <div className="ok-pile-stack">
        {shown.map((t, i) => {
          const depth = shown.length - 1 - i; // 0 = en üstteki
          const top = depth === 0;
          return (
            <div
              key={t.id}
              className={`ok-pile-tile ${top ? 'is-land' : ''} ${quietId && t.id === quietId ? 'is-quiet' : ''}`}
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
  onPick,
}: {
  meld: { id: string; type: string; tiles: Tile[] };
  owner: number;
  indicator: Tile | null;
  ready: boolean;
  onPick: () => void;
}) {
  return (
    <div
      className={`ok-meld ${meld.type} ${ready ? 'is-ready' : ''}`}
      data-drop="meld"
      data-owner={owner}
      data-meld={meld.id}
      onClick={onPick}
    >
      {meld.tiles.map((tile) => (
        <OkeyTile key={tile.id} tile={tile} indicator={indicator} small decorative />
      ))}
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
}: {
  state: OkeyPlusState;
  userId: string;
  userName: string;
  onAction: (action: OkeyPlusAction) => void;
  onNewTable?: () => void;
  onDissolve?: () => void;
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
    playing && indicator && hand.length > 0 ? packRack(hand, indicator, 'series') : Array(RACK_SLOTS).fill(null)
  ));
  const [drag, setDrag] = useState<Drag | null>(null);
  const [overSlot, setOverSlot] = useState<number | null>(null);
  const [overMeld, setOverMeld] = useState<string | null>(null);
  const [overDiscard, setOverDiscard] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [board, setBoard] = useState(false);
  const [menu, setMenu] = useState(false);
  const [hist, setHist] = useState<number | null>(null);
  const [ask, setAsk] = useState<'reset' | 'end' | 'leave' | 'dissolve' | null>(null);
  const [countdown, setCountdown] = useState(NEXT_HAND_SECONDS);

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
  useEffect(() => {
    handRef.current = hand;
  }, [hand]);
  useEffect(() => () => {
    peekTimers.current.forEach((t) => window.clearTimeout(t));
  }, []);
  const peekRef = useRef(peek);
  useEffect(() => {
    peekRef.current = peek;
  }, [peek]);
  const peekOkey = (id: string) => {
    const old = peekTimers.current.get(id);
    if (old) window.clearTimeout(old);
    peekTimers.current.delete(id);
    if (peekRef.current.has(id)) {
      setPeek((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      return;
    }
    setPeek((prev) => new Set(prev).add(id));
    peekTimers.current.set(id, window.setTimeout(() => {
      peekTimers.current.delete(id);
      setPeek((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }, 2000));
  };
  const throwPileRef = useRef<HTMLDivElement>(null);
  const takePileRef = useRef<HTMLDivElement>(null);
  const deckRef = useRef<HTMLButtonElement>(null);
  const [flight, setFlight] = useState<{ id: string; tile: Tile; x: number; y: number; w: number; h: number; dx: number; dy: number } | null>(null);

  useEffect(() => {
    if (!playing || !indicator) return;
    const frame = window.requestAnimationFrame(() => {
      if (!realHand) {
        setSlots(Array(RACK_SLOTS).fill(null));
        return;
      }
    const dealId = state.dealId ?? 0;
    if (dealRef.current !== dealId) {
      dealRef.current = dealId;
      setPicked(null);
      setSlots(packRack(hand, indicator, 'series'));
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
  }, [handKey, state.dealId, state.lastDrawnId, hand, indicator, playing, realHand]);

  useEffect(() => {
    if (state.phase !== 'finished' || over) return;
    const frame = window.requestAnimationFrame(() => setCountdown(NEXT_HAND_SECONDS));
    const id = window.setInterval(() => setCountdown((c) => c - 1), 1000);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearInterval(id);
    };
  }, [state.phase, state.handNo, over]);
  useEffect(() => {
    if (state.phase === 'finished' && !over && seated && countdown <= 0) onAction({ type: 'nextHand' });
  }, [countdown, state.phase, over, seated, onAction]);

  // Sıra bana doğru gidiyor: benden önce oynayan solumda (atığını alırım), sonraki sağımda.
  const seatAt = (offset: number) => (my + offset) % 4;
  const left = seatAt(1);
  const across = seatAt(2);
  const right = seatAt(3);

  const islekIds = useMemo(() => {
    const ids = new Set<string>();
    if (!indicator || !realHand) return ids;
    for (const tile of hand) {
      if (islekTile(state, tile)) ids.add(tile.id);
    }
    return ids;
  }, [hand, handKey, indicator, realHand, state]);
  const rackSets = indicator ? rackGroups(slots, hand) : [];
  const score = seated && indicator ? arrangedMeldPoints(rackSets, indicator) : 0;
  const rackSeries = rackSets.filter((g) => g.length >= 3);
  const rackPairs = rackSets.filter((g) => g.length === 2);
  const rackSeriesOk = !!indicator && canOpen(rackSeries, indicator, 'series');
  const rackPairsOk = !!indicator && canOpen(rackPairs, indicator, 'pairs');
  const canPlay = myTurn && state.mustDiscard;
  const notOpened = !state.opened[my];
  const canOpenSeries = canPlay && notOpened && rackSeriesOk;
  const canOpenPairs = canPlay && notOpened && rackPairsOk;
  const mustUseTaken = canPlay && state.drewFromDiscard && hand.some((t) => t.id === state.lastDrawnId);
  const thrown = state.discard[state.discard.length - 1];
  const canTake = myTurn && !state.mustDiscard && !!thrown;
  const canDraw = myTurn && !state.mustDiscard && state.pile.length > 0;
  const layGroups = canPlay && state.opened[my] ? autoMeldGroups(state, my) : [];

  const dropOnMeld = (owner: number, meldId: string, tileId: string) => {
    if (!canPlay || !indicator) return;
    const meld = state.table[owner]?.find((m) => m.id === meldId);
    const tile = byId.get(tileId);
    if (!meld || !tile) return;
    if (!attachToMeld(meld, tile, indicator) && swapWildInMeld(meld, tile, indicator)) {
      onAction({ type: 'swap', meldOwner: owner, meldId, tileId });
    } else {
      onAction({ type: 'attach', meldOwner: owner, meldId, tileId });
    }
  };

  const launch = (tile: Tile, from: DOMRect, to: DOMRect) => {
    setFlight({
      id: tile.id,
      tile,
      x: from.left,
      y: from.top,
      w: from.width,
      h: from.height,
      dx: to.left + to.width / 2 - (from.left + from.width / 2),
      dy: to.top + to.height / 2 - (from.top + from.height / 2),
    });
  };

  const throwTile = (tileId: string) => {
    if (!canPlay || !indicator) return;
    const tile = byId.get(tileId);
    const fromEl = document.querySelector(`[data-tile="${CSS.escape(tileId)}"]`);
    const toEl = throwPileRef.current;
    if (tile && fromEl && toEl) launch(tile, fromEl.getBoundingClientRect(), toEl.getBoundingClientRect());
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
    const from = state.drewFromDiscard ? takePileRef.current : deckRef.current;
    if (!from) return;
    const frame = window.requestAnimationFrame(() => {
      launch(tile, from.getBoundingClientRect(), to.getBoundingClientRect());
    });
    return () => window.cancelAnimationFrame(frame);
  }, [state.lastDrawnId, handKey, slots]);

  const clickSlot = (idx: number) => {
    const clicked = slots[idx];
    if (picked) {
      if (picked === clicked) {
        if (canPlay) throwTile(picked);
        else setPicked(null);
        return;
      }
      const from = slots.indexOf(picked);
      if (from >= 0) setSlots((prev) => moveOnRack(prev, from, idx));
      setPicked(null);
      return;
    }
    if (clicked) setPicked(clicked);
  };

  /* ── Sürükle bırak ── */
  const armRef = useRef<(Drag & { sx: number; sy: number; moved: boolean; overSlot: number | null; overMeld: string | null; overDiscard: boolean; raf: number }) | null>(null);
  const ghostRef = useRef<HTMLDivElement | null>(null);
  const actionRef = useRef(onAction);
  const ctxRef = useRef({ canPlay, canTake, canDraw, dropOnMeld });
  useEffect(() => {
    actionRef.current = onAction;
    throwRef.current = throwTile;
    ctxRef.current = { canPlay, canTake, canDraw, dropOnMeld };
  }, [onAction, canPlay, canTake, canDraw, dropOnMeld]);

  const arm = (tileId: string, from: Drag['from'], e: React.PointerEvent) => {
    if (e.button !== 0) return;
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
          if (ctx.canTake) actionRef.current({ type: 'takeDiscard' });
          return;
        }
        const to = Number(zone.dataset.slot);
        if (Number.isFinite(to)) setSlots((prev) => moveOnRack(prev, a.from as number, to));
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

  const openWith = (mode: 'series' | 'pairs') => {
    if (!indicator) return;
    const arranged = mode === 'pairs' ? rackPairs : rackSeries;
    if (!canOpen(arranged, indicator, mode)) return;
    onAction({ type: 'open', groups: arranged });
  };

  const sortRack = (mode: 'series' | 'pairs') => {
    if (indicator) setSlots(packRack(hand, indicator, mode));
    setPicked(null);
  };

  const dragTile = !drag ? null : drag.from === 'deck' ? DECK_BACK : drag.from === 'discard' ? thrown : byId.get(drag.tileId);
  const turnName = state.seats[state.turn]?.name ?? 'Oyuncu';
  const pickedTile = picked ? byId.get(picked) : undefined;
  const pickedFine = !!pickedTile && hand.length > 1 && !!indicator && (
    isWild(pickedTile, okeyFace(indicator)) || islekTile(state, pickedTile)
  );
  const hint = !playing
    ? state.lastText
    : !seated
      ? 'İzliyorsun. Bir botun plakasındaki Yerine geç ile o koltuğa oturursun.'
      : hand.length === 0 || concealed
        ? 'Elin açılıyor…'
      : myTurn
        ? mustUseTaken
          ? state.opened[my]
            ? 'Aldığın taşı pere işle ya da yeni per kur.'
            : 'Bu taşla açmayı dene. Açamazsan geri at, +101 yazılır.'
            : state.mustDiscard
            ? pickedFine
              ? 'Bu taşı atarsan +101 ceza yazılır.'
              : picked ? 'Seçili taşa tekrar dokun ya da atış yığınına bırak.' : 'Bir taş seç ve at.'
            : 'Desteden çek ya da soldaki taşı al.'
        : `${turnName} oynuyor…`;

  /* Atış yığınları: her oyuncunun attığı ve alınmamış taşlar */
  const dBy = state.discardBy ?? [];
  const trailOf = (seat: number) => {
    if (dBy.length !== state.discard.length) return seat === left ? state.discard : [];
    return state.discard.filter((_, i) => dBy[i] === seat);
  };

  const lanes = [my, right, across, left].map((seat) => ({ seat, melds: state.table[seat] ?? [] }));
  const result = state.result;
  const histTiles = hist === null ? [] : trailOf(hist);

  const seatProps = (seat: number) => {
    const self = seated && seat === viewer && state.seats[seat]?.userId === userId;
    const didOpen = state.opened[seat] === true;
    return {
      player: state.seats[seat],
      active: playing && state.turn === seat,
      handScore: self ? score : 0,
      openAt: didOpen ? (state.openPoints?.[seat] ?? 0) : 0,
      opened: didOpen,
      mode: didOpen ? state.openMode[seat] : null,
      mine: self,
      deadline: state.turnDeadline,
      onSit: !seated && state.seats[seat]?.type === 'bot'
        ? () => onAction({ type: 'sit', name: userName, seat })
        : undefined,
    };
  };

  const renderRow = (from: number, to: number) => slots.slice(from, to).map((id, i) => {
    const idx = from + i;
    const tile = id ? byId.get(id) : null;
    return (
      <div
        key={idx}
        className={`ok-slot ${tile ? 'has-tile' : ''} ${overSlot === idx ? 'is-over' : ''} ${flight?.id === id ? 'is-quiet' : ''}`}
        data-drop="slot"
        data-slot={idx}
        data-tile={id || undefined}
        onClick={(e) => {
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

  return (
    <div className="ok-root">
      {flight && (
        <div
          className="ok-flight"
          style={{
            left: flight.x,
            top: flight.y,
            width: flight.w,
            height: flight.h,
            fontSize: flight.w,
            ['--dx' as string]: `${flight.dx}px`,
            ['--dy' as string]: `${flight.dy}px`,
          }}
          onAnimationEnd={() => setFlight(null)}
        >
          <OkeyTile
            tile={flight.tile}
            indicator={indicator}
            decorative
            closed={!!indicator && isWild(flight.tile, okeyFace(indicator))}
          />
        </div>
      )}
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
            bot={state.seats[state.turn]?.type === 'bot'}
          />
        )}
        <div className="ok-top-right">
          <span className="ok-chip">Tek</span>
          <span className="ok-chip green">Okey ×2</span>
          <span className="ok-chip red">Katlamasız</span>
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
            tiles={trailOf(across)}
            indicator={indicator}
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
              <div key={seat} className={`ok-col ${seat === my ? 'mine' : ''}`}>
                <h4>
                  <b>{state.seats[seat]?.name}</b>
                  <small>{state.opened[seat] ? (state.openMode[seat] === 'pairs' ? 'Çift' : 'Seri') : 'Kapalı'}</small>
                </h4>
                <div className="ok-col-melds">
                  {state.opened[seat] === true && melds.map((meld) => (
                    <MeldRow
                      key={meld.id}
                      meld={meld}
                      owner={seat}
                      indicator={indicator}
                      ready={overMeld === meld.id || (!!picked && canPlay && state.opened[my])}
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
                  onAction({ type: 'drawPile' });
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
        </section>

        <div className="ok-throw-pad tr">
          <Pile
            tiles={trailOf(right)}
            indicator={indicator}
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
              pileRef={takePileRef}
              tiles={trailOf(left)}
              indicator={indicator}
              tone={canTake ? 'take' : undefined}
              tag={canTake ? 'AL' : undefined}
              dim={drag?.from === 'discard'}
              quietId={flight?.id}
              onTopDown={canTake ? (e) => arm(thrown.id, 'discard', e) : undefined}
              onOpen={() => setHist(left)}
              onClick={() => { if (canTake) onAction({ type: 'takeDiscard' }); }}
              title="Soldaki oyuncunun attığı taşlar"
            />
          </div>
          <div className="ok-status-mid">
            <Plate place="me" {...seatProps(my)} />
            {canOpenSeries && (
              <button type="button" className="ok-mini" onClick={() => openWith('series')}>Seri aç</button>
            )}
            {canOpenPairs && (
              <button type="button" className="ok-mini" onClick={() => openWith('pairs')}>Çift aç</button>
            )}
            <span className={`ok-hint ${myTurn ? 'mine' : ''}`}>{hint}</span>
            {mustUseTaken && !state.opened[my] && (
              <button type="button" className="ok-link" onClick={() => onAction({ type: 'returnDiscard' })}>Taşı geri bırak</button>
            )}
          </div>
          <div className="ok-status-side end">
            {canPlay && state.opened[my] && (
              <>
                <button type="button" className="ok-mini" onClick={() => onAction({ type: 'autoAttach' })}>İşle</button>
                <button
                  type="button"
                  className="ok-mini"
                  disabled={!layGroups.length}
                  onClick={() => layGroups.length && onAction({ type: 'meld', groups: layGroups })}
                >
                  Per Aç
                </button>
              </>
            )}
            <div
              className={`ok-throw-pad br ${canPlay ? 'is-armed' : ''} ${overDiscard && drag && drag.from !== 'deck' && drag.from !== 'discard' ? 'is-over' : ''}`}
              data-drop="discard"
              onClick={() => { if (picked && canPlay) throwTile(picked); }}
              title="Taşı bu alana bırakarak at"
            >
              <Pile
                pileRef={throwPileRef}
                tiles={trailOf(my)}
                indicator={indicator}
                tone={canPlay ? 'put' : undefined}
                tag={canPlay ? 'AT' : undefined}
                quietId={flight?.id}
                onOpen={() => setHist(my)}
                title="Yere atılan taşlar"
              />
            </div>
          </div>
        </div>

        <div className="ok-rack-row">
          <button
            type="button"
            className="ok-key"
            disabled={!seated || !indicator}
            onClick={() => sortRack('pairs')}
          >
            <span className="ok-key-ico"><i>5</i><i>5</i></span>
            <b>ÇİFT DİZ</b>
          </button>

          <div className={`ok-rack ${myTurn ? 'is-turn' : ''} ${picked || drag ? 'is-arranging' : ''}`}>
            <div className="ok-rack-slots">{renderRow(0, ROW_SLOTS)}</div>
            <div className="ok-rack-slots">{renderRow(ROW_SLOTS, RACK_SLOTS)}</div>
          </div>

          <button
            type="button"
            className="ok-key"
            disabled={!seated || !indicator}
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

      {state.phase === 'finished' && result && (
        <div className="ok-overlay" role="dialog" aria-modal>
          <div className="ok-modal sheet">
            <span className="ok-modal-kicker">{over ? 'Yazboz kapandı' : `${state.handNo}. el yazıldı`}</span>
            <h2>
              {result.winner !== null
                ? `${state.seats[result.winner]?.name} bitirdi${result.mult > 1 ? ` · ${result.mult === 4 ? '−404' : '−202'}` : ' · −101'}`
                : 'Deste bitti, el berabere'}
            </h2>
            {over && <Ranking state={state} />}
            <Yazboz state={state} me={my} />
            <p className="ok-note">Elinde kalan puan artı yazılır. Açmayan +202. Ceza +101. Bitiren −101. Seçilen el bitince en düşükten en yükseğe sıralanır.</p>
            <div className="ok-modal-actions">
              {seated && (
                <button type="button" className="ok-cta" onClick={() => onAction({ type: 'nextHand' })}>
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
            <span className="ok-modal-kicker">Masa</span>
            <h2>{ask === 'reset' ? 'Oyunu sıfırla' : ask === 'end' ? 'Oyunu bitir' : ask === 'leave' ? 'Masadan ayrıl' : 'Masayı dağıt'}</h2>
            <p>
              {ask === 'reset' ? 'Puanlar silinir, aynı masada 1. el yeniden başlar.'
                : ask === 'end' ? 'Bu el kapanır ve puanlar yazılır.'
                  : ask === 'leave' ? 'Yerine bot geçer, istersen sonra tekrar oturabilirsin.'
                    : 'Masa kapanır ve herkes listeye döner.'}
            </p>
            <div className="ok-modal-actions">
              <button type="button" className="ok-cta ghost" onClick={() => setAsk(null)}>Vazgeç</button>
              <button
                type="button"
                className={`ok-cta ${ask === 'dissolve' ? 'danger' : ''}`}
                onClick={() => {
                  const next = ask;
                  setAsk(null);
                  if (next === 'reset') onAction({ type: 'reset' });
                  else if (next === 'end') onAction({ type: 'endMatch' });
                  else if (next === 'leave') {
                    onAction({ type: 'leave', userId });
                    onNewTable?.();
                  } else onDissolve?.();
                }}
              >
                {ask === 'reset' ? 'Sıfırla' : ask === 'end' ? 'Bitir' : ask === 'leave' ? 'Ayrıl' : 'Dağıt'}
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
