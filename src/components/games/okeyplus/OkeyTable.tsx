'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { autoMeldGroups, autoOpenGroups, handMeldScore, matchOver, seatOf } from '@/lib/games/okeyplus/engine';
import { attachToMeld, canOpen, swapWildInMeld } from '@/lib/games/okeyplus/melds';
import { moveOnRack, packRack, rackGroups, RACK_SLOTS, ROW_SLOTS, syncRack, type Rack } from '@/lib/games/okeyplus/rack';
import { okeyFace, type Tile } from '@/lib/games/okeyplus/tiles';
import type { OkeyPlusAction, OkeyPlusState } from '@/lib/games/okeyplus/types';
import { OkeyTile } from './OkeyTile';

type Drag = {
  tileId: string;
  from: number | 'discard';
  x: number;
  y: number;
  ox: number;
  oy: number;
  w: number;
  h: number;
};

const COLOR_TR: Record<string, string> = { yellow: 'Sarı', red: 'Kırmızı', blue: 'Mavi', black: 'Siyah' };
const HUMAN_MS = 30_000;
const BOT_MS = 1_800;
const NEXT_HAND_SECONDS = 10;

/* ── Sıra sayacı ── */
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
  count,
  score,
  opened,
  mode,
  deadline,
  onSit,
}: {
  player?: { name: string; type: string; auto?: boolean };
  place: 'left' | 'across' | 'right' | 'me';
  active: boolean;
  count: number;
  score: number;
  opened: boolean;
  mode: 'series' | 'pairs' | null;
  deadline: number;
  onSit?: () => void;
}) {
  const bot = player?.type === 'bot' || !!player?.auto;
  const name = player?.name || 'Oyuncu';
  return (
    <div className={`ok-plate ${place} ${active ? 'is-turn' : ''}`}>
      <span className={`ok-avatar ${bot ? 'bot' : ''}`}>
        {bot ? (
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden><path d="M12 2a1 1 0 0 1 1 1v2h3a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3h3V3a1 1 0 0 1 1-1zM9 10a1.4 1.4 0 1 0 0 2.8A1.4 1.4 0 0 0 9 10zm6 0a1.4 1.4 0 1 0 0 2.8A1.4 1.4 0 0 0 15 10zm-6 5h6v1.5H9z" /></svg>
        ) : (
          name.slice(0, 1).toUpperCase()
        )}
      </span>
      <span className="ok-plate-name" title={name}>{name}</span>
      <span className="ok-plate-info">
        <b className="ok-plate-score">{score}</b>
        {place !== 'me' && <span className="ok-plate-count" title={`${count} taş`}>{count}</span>}
        {opened && <em>{mode === 'pairs' ? 'Çift' : 'Açtı'}</em>}
      </span>
      {onSit && <button type="button" className="ok-seat-sit" onClick={onSit}>Otur</button>}
      {active && <TurnTimer deadline={deadline} bot={bot} />}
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
}) {
  const shown = tiles.slice(-4);
  return (
    <div
      className={`ok-pile ${tone ? `is-${tone}` : ''} ${tiles.length ? '' : 'is-empty'}`}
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
              className="ok-pile-tile"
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
  const my = Math.max(0, seatOf(state, userId));
  const seated = seatOf(state, userId) >= 0;
  const playing = state.phase === 'playing';
  const myTurn = playing && state.turn === my && seated;
  const hand = useMemo(() => state.hands[my] || [], [state.hands, my]);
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
  const [picked, setPicked] = useState<string | null>(null);
  const [board, setBoard] = useState(false);
  const [menu, setMenu] = useState(false);
  const [hist, setHist] = useState<number | null>(null);
  const [ask, setAsk] = useState<'reset' | 'end' | 'leave' | 'dissolve' | null>(null);
  const [countdown, setCountdown] = useState(NEXT_HAND_SECONDS);

  const handKey = hand.map((t) => t.id).sort().join(',');
  const dealKey = `${state.handNo}-${playing}`;
  const dealRef = useRef<string | null>(null);

  useEffect(() => {
    if (playing && indicator && hand.length > 0 && dealRef.current !== dealKey) {
      dealRef.current = dealKey;
      setSlots(packRack(hand, indicator, 'series'));
      return;
    }
    setSlots((prev) => syncRack(prev, hand, indicator));
  }, [handKey, dealKey, hand, indicator, playing]);

  useEffect(() => {
    if (state.phase !== 'finished' || over) return;
    setCountdown(NEXT_HAND_SECONDS);
    const id = window.setInterval(() => setCountdown((c) => c - 1), 1000);
    return () => window.clearInterval(id);
  }, [state.phase, state.handNo, over]);
  useEffect(() => {
    if (state.phase === 'finished' && !over && seated && countdown <= 0) onAction({ type: 'nextHand' });
  }, [countdown, state.phase, over, seated, onAction]);

  // Sıra bana doğru gidiyor: benden önce oynayan solumda (atığını alırım), sonraki sağımda.
  const seatAt = (offset: number) => (my + offset) % 4;
  const left = seatAt(1);
  const across = seatAt(2);
  const right = seatAt(3);

  const score = indicator ? handMeldScore(state, my) : 0;
  const rackSets = indicator ? rackGroups(slots, hand) : [];
  const rackSeries = rackSets.filter((g) => g.length >= 3);
  const rackPairs = rackSets.filter((g) => g.length === 2);
  const rackSeriesOk = !!indicator && canOpen(rackSeries, indicator, 'series');
  const rackPairsOk = !!indicator && canOpen(rackPairs, indicator, 'pairs');
  const canPlay = myTurn && state.mustDiscard;
  const notOpened = !state.opened[my];
  const canOpenSeries = canPlay && notOpened && (rackSeriesOk || score >= 101);
  const canOpenPairs = canPlay && notOpened && (rackPairsOk || autoOpenGroups(state, my, 'pairs').groups.length >= 5);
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

  const throwTile = (tileId: string) => {
    if (!canPlay) return;
    onAction({ type: 'discard', tileId });
    setPicked(null);
  };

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
  const armRef = useRef<(Drag & { sx: number; sy: number; moved: boolean }) | null>(null);
  const actionRef = useRef(onAction);
  actionRef.current = onAction;
  const ctxRef = useRef({ canPlay, canTake, dropOnMeld });
  ctxRef.current = { canPlay, canTake, dropOnMeld };

  const arm = (tileId: string, from: Drag['from'], e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    armRef.current = {
      tileId, from, x: e.clientX, y: e.clientY,
      ox: e.clientX - rect.left, oy: e.clientY - rect.top, w: rect.width, h: rect.height,
      sx: e.clientX, sy: e.clientY, moved: false,
    };
  };

  useEffect(() => {
    const hit = (x: number, y: number) => document.elementFromPoint(x, y);
    const move = (e: PointerEvent) => {
      const a = armRef.current;
      if (!a) return;
      if (!a.moved && (e.clientX - a.sx) ** 2 + (e.clientY - a.sy) ** 2 < 36) return;
      a.moved = true;
      setDrag({ tileId: a.tileId, from: a.from, x: e.clientX, y: e.clientY, ox: a.ox, oy: a.oy, w: a.w, h: a.h });
      const el = hit(e.clientX, e.clientY);
      const slot = (el?.closest?.('[data-drop="slot"]') as HTMLElement | null)?.dataset.slot;
      setOverSlot(slot !== undefined ? Number(slot) : null);
      setOverMeld((el?.closest?.('[data-drop="meld"]') as HTMLElement | null)?.dataset.meld ?? null);
    };
    const up = (e: PointerEvent) => {
      const a = armRef.current;
      armRef.current = null;
      setOverSlot(null);
      setOverMeld(null);
      setDrag(null);
      if (!a?.moved) return;
      const zone = hit(e.clientX, e.clientY)?.closest?.('[data-drop]') as HTMLElement | null;
      if (!zone) return;
      const kind = zone.dataset.drop;
      const ctx = ctxRef.current;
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
        if (ctx.canPlay) {
          actionRef.current({ type: 'discard', tileId: a.tileId });
          setPicked(null);
        }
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

  const openWith = (mode: 'series' | 'pairs') => {
    if (!indicator) return;
    const arranged = mode === 'pairs' ? rackPairs : rackSeries;
    if (canOpen(arranged, indicator, mode)) {
      onAction({ type: 'open', groups: arranged });
      return;
    }
    onAction({ type: 'open', groups: autoOpenGroups(state, my, mode).groups });
  };

  const sortRack = (mode: 'series' | 'pairs') => {
    if (indicator) setSlots(packRack(hand, indicator, mode));
    setPicked(null);
  };

  const dragTile = drag ? (drag.from === 'discard' ? thrown : byId.get(drag.tileId)) : null;
  const turnName = state.seats[state.turn]?.name ?? 'Oyuncu';
  const hint = !playing
    ? state.lastText
    : !seated
      ? `${turnName} oynuyor…`
      : myTurn
        ? mustUseTaken
          ? state.opened[my]
            ? 'Aldığın taşı pere işle ya da yeni per kur.'
            : 'Aldığın taşla elini açmalısın.'
          : state.mustDiscard
            ? picked ? 'Seçili taşa tekrar dokun ya da atış yığınına bırak.' : 'Bir taş seç ve at.'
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

  const seatProps = (seat: number) => ({
    player: state.seats[seat],
    active: playing && state.turn === seat,
    count: state.hands[seat]?.length || 0,
    score: state.totals[seat],
    opened: state.opened[seat],
    mode: state.openMode[seat],
    deadline: state.turnDeadline,
    onSit: !seated && state.seats[seat]?.type === 'bot' ? () => onAction({ type: 'sit', name: userName }) : undefined,
  });

  const renderRow = (from: number, to: number) => slots.slice(from, to).map((id, i) => {
    const idx = from + i;
    const tile = id ? byId.get(id) : null;
    return (
      <div
        key={idx}
        className={`ok-slot ${tile ? 'has-tile' : ''} ${overSlot === idx ? 'is-over' : ''}`}
        data-drop="slot"
        data-slot={idx}
        onClick={() => clickSlot(idx)}
      >
        {tile && (
          <OkeyTile
            tile={tile}
            indicator={indicator}
            selected={!!id && picked === id}
            dim={drag?.from === idx}
            onPointerDown={(e) => arm(tile.id, idx, e)}
          />
        )}
      </div>
    );
  });

  return (
    <div className="ok-root">
      <header className="ok-top">
        <div className="ok-top-left">
          <span className="ok-brand">101Kule</span>
          <span className="ok-pill gold">{state.handNo || 1}/11 El</span>
        </div>
        <div className="ok-top-right">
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
        <aside className="ok-rail left">
          <Pile
            tiles={trailOf(across)}
            indicator={indicator}
            onOpen={() => setHist(across)}
            title={`${state.seats[across]?.name} attıkları`}
          />
          <Plate place="left" {...seatProps(left)} />
          <Pile
            tiles={trailOf(left)}
            indicator={indicator}
            tone={canTake ? 'take' : undefined}
            tag={canTake ? 'AL' : undefined}
            dim={drag?.from === 'discard'}
            onTopDown={canTake ? (e) => arm(thrown.id, 'discard', e) : undefined}
            onOpen={() => setHist(left)}
            onClick={() => { if (canTake) onAction({ type: 'takeDiscard' }); }}
            title="Soldaki oyuncunun attığı taşlar"
          />
        </aside>

        <div className="ok-top-plate"><Plate place="across" {...seatProps(across)} /></div>

        <section className="ok-board">
          <div className="ok-board-mark" aria-hidden>101</div>
          <div className="ok-board-cols">
            {lanes.map(({ seat, melds }) => (
              <div key={seat} className={`ok-col ${seat === my ? 'mine' : ''}`}>
                <h4>
                  <b>{state.seats[seat]?.name}</b>
                  <small>{state.opened[seat] ? (state.openMode[seat] === 'pairs' ? 'Çift' : 'Seri') : 'Kapalı'}</small>
                </h4>
                <div className="ok-col-melds">
                  {melds.map((meld) => (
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
        </section>

        <aside className="ok-info">
          <span className="ok-chip">Tek</span>
          <span className="ok-chip green">Okey ×2</span>
          <span className="ok-chip red">Katlamasız</span>
          <span className="ok-chip">{state.handNo || 1}/11 El</span>
          <div className="ok-ind">
            <small>Gösterge</small>
            {indicator && <OkeyTile tile={indicator} indicator={indicator} decorative />}
            {okey && <em>Okey: {COLOR_TR[okey.color]} {okey.n}</em>}
          </div>
          <button
            type="button"
            className={`ok-deck ${canDraw ? 'is-active' : ''}`}
            disabled={!canDraw}
            onClick={() => onAction({ type: 'drawPile' })}
            title={canDraw ? 'Desteden taş çek' : undefined}
          >
            <span className="ok-deck-layer l3" />
            <span className="ok-deck-layer l2" />
            <span className="ok-deck-top"><b>{state.pile.length}</b></span>
            {canDraw && <em>ÇEK</em>}
          </button>
        </aside>

        <aside className="ok-rail right">
          <Pile
            tiles={trailOf(right)}
            indicator={indicator}
            onOpen={() => setHist(right)}
            title={`${state.seats[right]?.name} attıkları`}
          />
          <Plate place="right" {...seatProps(right)} />
          <Pile
            tiles={trailOf(my)}
            indicator={indicator}
            dropZone
            tone={canPlay ? 'put' : undefined}
            tag={canPlay ? 'AT' : undefined}
            onOpen={() => setHist(my)}
            onClick={() => { if (picked && canPlay) throwTile(picked); }}
            title="Taşı buraya bırakarak at"
          />
        </aside>
      </main>

      {/* ── Alt: durum + ıstaka ── */}
      <footer className="ok-foot">
        <div className="ok-status">
          <div className="ok-status-side">
            <div className={`ok-score ${score >= 101 ? 'can-open' : ''}`} title="Elindeki perlerin toplamı. Açmak için 101 gerekir.">
              <small>Puan</small>
              <b>{score}</b>
            </div>
          </div>
          <div className="ok-status-mid">
            <Plate place="me" {...seatProps(my)} onSit={undefined} />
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
          </div>
        </div>

        <div className="ok-rack-row">
          <button
            type="button"
            className={`ok-key ${canOpenPairs ? 'is-ready' : ''}`}
            disabled={!seated || !indicator}
            onClick={() => (canOpenPairs ? openWith('pairs') : sortRack('pairs'))}
          >
            <span className="ok-key-ico"><i>5</i><i>5</i></span>
            <b>{canOpenPairs ? 'ÇİFT AÇ' : 'ÇİFT DİZ'}</b>
          </button>

          <div className={`ok-rack ${myTurn ? 'is-turn' : ''} ${picked || drag ? 'is-arranging' : ''}`}>
            <div className="ok-rack-slots">{renderRow(0, ROW_SLOTS)}</div>
            <div className="ok-rack-slots">{renderRow(ROW_SLOTS, RACK_SLOTS)}</div>
          </div>

          <button
            type="button"
            className={`ok-key ${canOpenSeries ? 'is-ready' : ''}`}
            disabled={!seated || !indicator}
            onClick={() => (canOpenSeries ? openWith('series') : sortRack('series'))}
          >
            <span className="ok-key-ico"><i>1</i><i>2</i><i>3</i></span>
            <b>{canOpenSeries ? 'SERİ AÇ' : 'SERİ DİZ'}</b>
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
          <div className="ok-modal">
            <span className="ok-modal-kicker">{over ? 'Oyun tamamlandı' : `${state.handNo}. el bitti`}</span>
            <h2>
              {result.winner !== null
                ? `${state.seats[result.winner]?.name} bitirdi${result.mult > 1 ? ' · puanlar 2 kat' : ''}`
                : 'Deste bitti, el berabere'}
            </h2>
            <ul className="ok-table">
              <li className="head"><span>Oyuncu</span><span>Bu el</span><span>Toplam</span></li>
              {state.seats.map((s, i) => {
                const best = state.totals[i] === Math.min(...state.totals);
                return (
                  <li key={i} className={`${i === my ? 'me' : ''} ${best ? 'best' : ''}`}>
                    <span>{s.name}{i === result.winner ? ' ★' : ''}</span>
                    <span>{result.add[i] > 0 ? '+' : ''}{result.add[i]}</span>
                    <span>{state.totals[i]}</span>
                  </li>
                );
              })}
            </ul>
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
          <div className="ok-modal small">
            <span className="ok-modal-kicker">101Kule</span>
            <h2>Puan tablosu</h2>
            <ul className="ok-table">
              <li className="head"><span>Oyuncu</span><span>Son el</span><span>Toplam</span></li>
              {state.seats.map((s, i) => (
                <li key={i} className={i === my ? 'me' : ''}>
                  <span>{s.name}</span>
                  <span>{result ? `${result.add[i] > 0 ? '+' : ''}${result.add[i]}` : '–'}</span>
                  <span>{state.totals[i]}</span>
                </li>
              ))}
            </ul>
            <p className="ok-note">En düşük puan kazanır. Elini açmayan 202 yazar; okey atarak ya da çiftle bitirince puanlar iki katına çıkar.</p>
            <div className="ok-modal-actions">
              <button type="button" className="ok-cta" onClick={() => setBoard(false)}>Kapat</button>
            </div>
          </div>
        </div>
      )}

      {drag && dragTile && typeof document !== 'undefined' && createPortal(
        <div className="ok-drag" style={{ left: drag.x - drag.ox, top: drag.y - drag.oy, width: drag.w, height: drag.h, '--ok-tile': `${drag.w}px` } as React.CSSProperties}>
          <OkeyTile tile={dragTile} indicator={indicator} ghost decorative />
        </div>,
        document.body,
      )}
    </div>
  );
}
