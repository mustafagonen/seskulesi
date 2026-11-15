'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { autoOpenGroups, handMeldScore, matchOver, seatOf } from '@/lib/games/okeyplus/engine';
import { canOpen } from '@/lib/games/okeyplus/melds';
import { moveOnRack, packRack, rackGroups, RACK_SLOTS, ROW_SLOTS, syncRack } from '@/lib/games/okeyplus/rack';
import { COLOR_TR, okeyFace, type Tile } from '@/lib/games/okeyplus/tiles';
import type { OkeyPlusAction, OkeyPlusState } from '@/lib/games/okeyplus/types';
import { OkeyTile } from './OkeyTile';

type Drag = {
  tileId: string;
  from: number | 'discard';
  x: number; y: number;
  ox: number; oy: number;
  w: number; h: number;
};

/* ── Turn Timer Bar ── */
function TurnTimerBar({ deadline, bot }: { deadline: number; bot: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  const maxWait = bot ? 2500 : 30000;
  const startRef = useRef(Date.now());

  useEffect(() => {
    startRef.current = Date.now();
    const id = window.setInterval(() => setNow(Date.now()), 150);
    return () => window.clearInterval(id);
  }, [bot, deadline]);

  const end = deadline > 0 ? deadline : startRef.current + maxWait;
  const remaining = Math.max(0, end - now);
  const pct = Math.min(100, Math.max(0, (remaining / maxWait) * 100));

  return (
    <div className="op-turn-timer-track">
      <div
        className={`op-turn-timer-fill ${pct < 25 ? 'urgent' : ''}`}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

/* ── Player Profile Box (101 Okey Plus Şık Modern Kart Tasarımı) ── */
function PlayerCard({
  player,
  active,
  handCount,
  deadline,
  isMe,
  chips,
  onSit,
  position,
}: {
  player?: { name: string; type: string; userId: string };
  active: boolean;
  handCount: number;
  deadline?: number;
  isMe?: boolean;
  chips?: string;
  onSit?: () => void;
  position?: 'left' | 'across' | 'right';
}) {
  const isBot = player?.type === 'bot';
  const name = player?.name || (onSit ? 'Koltuk Boş' : 'Oyuncu');

  return (
    <div className={`op-player-card ${position || ''} ${active ? 'is-turn' : ''} ${isMe ? 'is-me' : ''}`}>
      <div className="op-player-card-inner">
        <div className={`op-player-avatar-ring ${active ? 'is-turn-ring' : ''}`}>
          <div className={`op-player-avatar ${isBot ? 'bot' : ''}`}>
            {isBot ? '🤖' : (name.slice(0, 1) || '?').toUpperCase()}
          </div>
          {isBot ? (
            <span className="op-player-bot-badge">BOT</span>
          ) : (
            <span className="op-player-vip-badge">★</span>
          )}
        </div>
        <div className="op-player-details">
          <div className="op-player-name-row">
            <span className="op-player-name" title={name}>{name}</span>
            {!isMe && handCount > 0 && (
              <span className="op-player-hand-chip" title={`${handCount} taş kaldı`}>
                🂠 {handCount}
              </span>
            )}
          </div>
          <span className="op-player-chips">
            <span className="op-coin-icon">🪙</span> {chips || (isBot ? '10.000' : '54.241')}
          </span>
        </div>
        {onSit && (
          <button type="button" className="op-sit-btn" onClick={onSit}>
            Otur
          </button>
        )}
      </div>

      {active && (
        <div className="op-player-active-footer">
          <span className="op-turn-pill-live">⚡ Sıra Onda</span>
          <TurnTimerBar deadline={deadline || 0} bot={isBot} />
        </div>
      )}
    </div>
  );
}

/* ── Per Grubu Bileşeni ── */
function MeldGroup({
  meld,
  indicator,
  onAttach,
}: {
  meld: { id: string; owner: number; type: string; tiles: Tile[] };
  indicator: Tile | null;
  onAttach?: (owner: number, meldId: string) => void;
}) {
  return (
    <div
      className="op-meld-group"
      data-drop="meld"
      data-owner={meld.owner}
      data-meld={meld.id}
      onClick={() => onAttach?.(meld.owner, meld.id)}
      title="Taş işlemek için tıkla"
    >
      {meld.tiles.map((tile, i) => (
        <OkeyTile
          key={`${meld.id}-${tile.id}-${i}`}
          tile={tile}
          indicator={indicator}
          small
          decorative
        />
      ))}
    </div>
  );
}

/* ══════════════════════════════════════════════════════
   Ana Bileşen: OkeyTable (101 Okey Plus Birebir Tasarım)
══════════════════════════════════════════════════════ */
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
  const myTurn = state.phase === 'playing' && state.turn === my && seated;
  const hand = state.hands[my] || [];
  const byId = useMemo(() => new Map(hand.map((t) => [t.id, t])), [hand]);

  // 26 Slotluk Istaka (13 Üst, 13 Alt)
  const [slots, setSlots] = useState<(string | null)[]>(() => {
    if (state.phase === 'playing' && state.indicator && hand.length > 0) {
      return packRack(hand, state.indicator, 'series');
    }
    return Array(RACK_SLOTS).fill(null);
  });
  const [drag, setDrag] = useState<Drag | null>(null);
  const [dragOverSlot, setDragOverSlot] = useState<number | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [scoreBoard, setScoreBoard] = useState(false);

  const handKey = hand.map((t) => t.id).sort().join(',');
  const dealKey = `${state.handNo}-${state.phase === 'playing'}`;
  const dealRef = useRef<string | null>(null);

  // Yeni el başlayınca istakayı seri diz. Çekilen taş sona, atılan taş raftan düşer.
  useEffect(() => {
    if (state.phase === 'playing' && state.indicator && hand.length > 0 && dealRef.current !== dealKey) {
      dealRef.current = dealKey;
      setSlots(packRack(hand, state.indicator, 'series'));
      return;
    }
    setSlots((prev) => syncRack(prev, hand, state.indicator));
  }, [handKey, dealKey, hand, state.indicator, state.phase]);

  // Oyun / el bittiğinde takılı kalmayı önleyen otomatik sonraki ele geçme (8 saniye)
  useEffect(() => {
    if (state.phase !== 'finished') return;
    const timer = setTimeout(() => {
      onAction({ type: 'nextHand' });
    }, 8000);
    return () => clearTimeout(timer);
  }, [state.phase, state.handNo, onAction]);

  const okey = state.indicator ? okeyFace(state.indicator) : null;
  const over = matchOver(state);

  const leftSeatIdx = (my + 1) % 4;
  const acrossSeatIdx = (my + 2) % 4;
  const rightSeatIdx = (my + 3) % 4;

  const leftPlayer = state.seats[leftSeatIdx];
  const acrossPlayer = state.seats[acrossSeatIdx];
  const rightPlayer = state.seats[rightSeatIdx];
  const mePlayer = state.seats[my];

  const score = state.indicator ? handMeldScore(state, my) : 0;
  const arrangedSeries = state.indicator ? rackGroups(slots, hand).filter((g) => g.length >= 3) : [];
  const arrangedPairs = state.indicator ? rackGroups(slots, hand).filter((g) => g.length === 2) : [];
  const rackCanSeries = !!state.indicator && canOpen(arrangedSeries, state.indicator, 'series');
  const rackCanPairs = !!state.indicator && canOpen(arrangedPairs, state.indicator, 'pairs');
  const canOpenSeries = myTurn && state.mustDiscard && !state.opened[my] && (score >= 101 || rackCanSeries);
  const canOpenPairs = myTurn && state.mustDiscard && !state.opened[my] && (autoOpenGroups(state, my, 'pairs').groups.length >= 5 || rackCanPairs);
  const mustOpenTaken = myTurn && state.mustDiscard && state.drewFromDiscard && !state.opened[my];

  const thrown = state.discard[state.discard.length - 1];

  /* ── Slot Tıklama ile Serbest Yer Değiştirme (İstediğin Yere Koyma) ── */
  const handleSlotClick = (targetIdx: number) => {
    const clickedId = slots[targetIdx];

    // Eğer zaten seçili bir taş varsa:
    if (picked) {
      if (picked === clickedId) {
        // Aynı taşa tıklandı: Eğer taş atma sırasıysa at, değilse seçimi kaldır
        if (myTurn && state.mustDiscard) {
          throwTile(picked);
        } else {
          setPicked(null);
        }
      } else {
        // Farklı bir slota tıklandı (Boş veya dolu): Taşı oraya taşı / takas et!
        const fromIdx = slots.indexOf(picked);
        if (fromIdx >= 0) {
          setSlots((prev) => moveOnRack(prev, fromIdx, targetIdx));
        }
        setPicked(null);
      }
    } else {
      // Seçili taş yok: Tıklanan slotta taş varsa seç
      if (clickedId) {
        setPicked(clickedId);
      }
    }
  };

  /* ── Sürükleme ancak parmak yer değiştirince başlar; düz tıklama seçer ── */
  const armRef = useRef<(Drag & { sx: number; sy: number; moved: boolean }) | null>(null);
  const actionRef = useRef(onAction);
  actionRef.current = onAction;
  const turnRef = useRef({ myTurn, mustDiscard: state.mustDiscard });
  turnRef.current = { myTurn, mustDiscard: state.mustDiscard };

  const armDrag = (tileId: string, from: Drag['from'], e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    armRef.current = {
      tileId, from,
      x: e.clientX, y: e.clientY,
      ox: e.clientX - rect.left, oy: e.clientY - rect.top,
      w: rect.width, h: rect.height,
      sx: e.clientX, sy: e.clientY, moved: false,
    };
  };

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const arm = armRef.current;
      if (!arm) return;
      const dx = e.clientX - arm.sx;
      const dy = e.clientY - arm.sy;
      if (!arm.moved && dx * dx + dy * dy < 36) return;
      arm.moved = true;
      setDrag({
        tileId: arm.tileId, from: arm.from,
        x: e.clientX, y: e.clientY,
        ox: arm.ox, oy: arm.oy, w: arm.w, h: arm.h,
      });
      const ghost = document.elementFromPoint(e.clientX, e.clientY);
      const zone = ghost?.closest?.('[data-drop="slot"]') as HTMLElement | null;
      const s = zone?.dataset?.slot;
      setDragOverSlot(s !== undefined ? Number(s) : null);
    };
    const up = (e: PointerEvent) => {
      const arm = armRef.current;
      armRef.current = null;
      setDragOverSlot(null);
      setDrag(null);
      if (!arm?.moved) return;
      const ghost = document.elementFromPoint(e.clientX, e.clientY);
      const zone = ghost?.closest?.('[data-drop]') as HTMLElement | null;
      if (!zone) return;
      const kind = zone.dataset.drop;
      const turn = turnRef.current;

      if (kind === 'slot') {
        const to = Number(zone.dataset.slot);
        if (arm.from === 'discard') {
          if (turn.myTurn && !turn.mustDiscard) actionRef.current({ type: 'takeDiscard' });
          return;
        }
        if (Number.isFinite(to)) setSlots((prev) => moveOnRack(prev, arm.from as number, to));
        return;
      }

      if (kind === 'my-discard') {
        if (arm.from === 'discard' || !turn.myTurn || !turn.mustDiscard) return;
        actionRef.current({ type: 'discard', tileId: arm.tileId });
        setPicked(null);
        return;
      }

      if (kind === 'meld') {
        if (arm.from === 'discard' || !turn.myTurn || !turn.mustDiscard) return;
        actionRef.current({
          type: 'attach',
          meldOwner: Number(zone.dataset.owner),
          meldId: zone.dataset.meld || '',
          tileId: arm.tileId,
        });
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, []);

  const throwTile = (tileId: string) => {
    if (!myTurn || !state.mustDiscard) return;
    onAction({ type: 'discard', tileId });
    setPicked(null);
  };

  const openMode = (mode: 'series' | 'pairs') => {
    if (!state.indicator) return;
    const arranged = mode === 'pairs' ? arrangedPairs : arrangedSeries;
    if (canOpen(arranged, state.indicator, mode)) {
      onAction({ type: 'open', groups: arranged });
      return;
    }
    const plan = autoOpenGroups(state, my, mode);
    onAction({ type: 'open', groups: plan.groups });
  };

  const dragTile = drag ? (drag.from === 'discard' ? thrown : byId.get(drag.tileId)) : null;

  const allMelds = [0, 1, 2, 3].flatMap((seat) =>
    state.table[seat].map((meld) => ({ ...meld, owner: seat }))
  );

  return (
    <div className="op-table-view">
      {/* ── Üst Başlık Çubuğu ── */}
      <header className="op-topbar">
        <div className="op-topbar-left">
          <div className="op-chip-pill">
            <span className="op-chip-badge">🪙</span>
            <span className="op-chip-amount">20.000</span>
          </div>
          <button type="button" className="op-bonus-btn">
            <span className="op-bonus-chest">🎁</span> Bonus Al
          </button>
        </div>

        <div className="op-topbar-center">
          <div className="op-topbar-user">
            <span className="op-topbar-user-icon">👤</span>
            <span className="op-topbar-user-name">{userName}</span>
            <span className="op-topbar-charm" title="Uğur">☂️</span>
          </div>

          <div className="op-mode-badges-topbar">
            <span className="op-topbar-mode-pill">Tek</span>
            <span className="op-topbar-mode-pill highlight">Yardımlı</span>
            <span className="op-topbar-mode-pill">Katlamasız</span>
            <span className="op-topbar-mode-pill el-count">{state.handNo || 1}/11 El</span>
          </div>

          <div className="op-mini-score-bar" onClick={() => setScoreBoard(true)} title="Puan Tablosu">
            {state.seats.map((s, i) => (
              <span key={i} className={`op-topbar-score-item ${i === my ? 'is-me' : ''}`}>
                <span className="op-topbar-score-name">{s.name.slice(0, 3)}:</span>
                <span className="op-topbar-score-val">{state.totals[i]}</span>
              </span>
            ))}
          </div>
        </div>

        <div className="op-topbar-right">
          <button type="button" className="op-buy-btn">
            <span className="op-buy-coins">🪙</span> SATIN AL
          </button>
          <button
            type="button"
            className="op-topbar-tool-btn"
            onClick={() => setScoreBoard(true)}
            title="Puan Tablosu"
          >
            📊
          </button>
          {over && onNewTable && (
            <button type="button" className="op-topbar-tool-btn highlight" onClick={onNewTable}>
              Yeni Masa
            </button>
          )}
        </div>
      </header>

      {/* ── Ana Masa Alanı ── */}
      <main className="op-felt-arena">
        {/* Sol Oyuncu */}
        <div className="op-player-slot left">
          <PlayerCard
            position="left"
            player={leftPlayer}
            active={state.phase === 'playing' && state.turn === leftSeatIdx}
            handCount={state.hands[leftSeatIdx]?.length || 0}
            deadline={state.turnDeadline}
            onSit={!seated && leftPlayer?.type === 'bot' ? () => onAction({ type: 'sit', name: userName }) : undefined}
          />
        </div>

        {/* Karşı Oyuncu */}
        <div className="op-player-slot across">
          <PlayerCard
            position="across"
            player={acrossPlayer}
            active={state.phase === 'playing' && state.turn === acrossSeatIdx}
            handCount={state.hands[acrossSeatIdx]?.length || 0}
            deadline={state.turnDeadline}
            onSit={!seated && acrossPlayer?.type === 'bot' ? () => onAction({ type: 'sit', name: userName }) : undefined}
          />
        </div>

        {/* Sağ Oyuncu */}
        <div className="op-player-slot right">
          <PlayerCard
            position="right"
            player={rightPlayer}
            active={state.phase === 'playing' && state.turn === rightSeatIdx}
            handCount={state.hands[rightSeatIdx]?.length || 0}
            deadline={state.turnDeadline}
            onSit={!seated && rightPlayer?.type === 'bot' ? () => onAction({ type: 'sit', name: userName }) : undefined}
          />
        </div>

        {/* ── 3D Masa Üstü 101 KULE Amblemi ── */}
        <div className="op-3d-emblem-banner" aria-hidden>
          <div className="op-emblem-sunburst" />
          <div className="op-emblem-101">
            <span className="op-emblem-digit">1</span>
            <span className="op-emblem-digit zero">0</span>
            <span className="op-emblem-digit">1</span>
          </div>
          <div className="op-emblem-ribbon">
            <span className="op-emblem-ribbon-tail left" />
            <span className="op-emblem-ribbon-text">KULE</span>
            <span className="op-emblem-ribbon-tail right" />
          </div>
        </div>

        {/* ── Karşı Oyuncu 3D Ahşap Istakası & Taş Desteleri (Görseldeki Arka Raf) ── */}
        <div className="op-3d-across-shelf-row">
          <div className="op-3d-tile-pack left-pack">
            <span className="op-tile-stack-layer l3" />
            <span className="op-tile-stack-layer l2" />
            <span className="op-tile-stack-layer l1">5</span>
          </div>
          <div className="op-3d-rack-across">
            <div className="op-3d-rack-across-back">
              <span className="op-3d-across-stamp">101 KULE</span>
            </div>
          </div>
          <div className="op-3d-tile-pack right-pack">
            <span className="op-tile-stack-layer l3" />
            <span className="op-tile-stack-layer l2" />
            <span className="op-tile-stack-layer l1">5</span>
          </div>
        </div>

        {/* ── Yan Oyuncuların 3D Ahşap Istaka Kanatları (Görseldeki Sol ve Sağ Istaka Yan Profili) ── */}
        <div className="op-3d-side-rack left">
          <div className="op-3d-side-wood-block">
            <div className="op-3d-side-step top" />
            <div className="op-3d-side-step bottom" />
          </div>
          <div className="op-3d-side-metal-trim" />
        </div>
        <div className="op-3d-side-rack right">
          <div className="op-3d-side-wood-block">
            <div className="op-3d-side-step top" />
            <div className="op-3d-side-step bottom" />
          </div>
          <div className="op-3d-side-metal-trim" />
        </div>

        {/* ── Ortadaki Üç Bölmeli Izgara & Per Alanı (Görseldeki Su Yolu Izgarası) ── */}
        <div className="op-center-stage">
          <div className="op-grid-board">
            <div className="op-grid-panel left">
              <div className="op-grid-watermark">
                <span className="op-watermark-title">101</span>
                <span className="op-watermark-sub">KULE</span>
              </div>
              <div className="op-melds-container">
                {allMelds.slice(0, Math.ceil(allMelds.length / 3)).map((meld) => (
                  <MeldGroup
                    key={meld.id}
                    meld={meld}
                    indicator={state.indicator}
                    onAttach={
                      state.opened[my] && myTurn && state.mustDiscard && picked
                        ? (owner, id) => onAction({ type: 'attach', meldOwner: owner, meldId: id, tileId: picked })
                        : undefined
                    }
                  />
                ))}
              </div>
            </div>

            <div className="op-grid-divider" />

            <div className="op-grid-panel center">
              <div className="op-grid-watermark">
                <span className="op-watermark-title">101</span>
                <span className="op-watermark-sub">KULE</span>
              </div>
              <div className="op-melds-container">
                {allMelds.slice(Math.ceil(allMelds.length / 3), Math.ceil((allMelds.length * 2) / 3)).map((meld) => (
                  <MeldGroup
                    key={meld.id}
                    meld={meld}
                    indicator={state.indicator}
                    onAttach={
                      state.opened[my] && myTurn && state.mustDiscard && picked
                        ? (owner, id) => onAction({ type: 'attach', meldOwner: owner, meldId: id, tileId: picked })
                        : undefined
                    }
                  />
                ))}
              </div>
            </div>

            <div className="op-grid-divider" />

            <div className="op-grid-panel right">
              <div className="op-grid-watermark">
                <span className="op-watermark-title">101</span>
                <span className="op-watermark-sub">KULE</span>
              </div>
              <div className="op-melds-container">
                {allMelds.slice(Math.ceil((allMelds.length * 2) / 3)).map((meld) => (
                  <MeldGroup
                    key={meld.id}
                    meld={meld}
                    indicator={state.indicator}
                    onAttach={
                      state.opened[my] && myTurn && state.mustDiscard && picked
                        ? (owner, id) => onAction({ type: 'attach', meldOwner: owner, meldId: id, tileId: picked })
                        : undefined
                    }
                  />
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* ── 3D Masa Üstü Taş Çekme Destesi & Gösterge (Görseldeki Sağ Yan Duruş) ── */}
        <div className="op-3d-table-deck-station">
          {/* Gösterge gerçek çevrilen taştır. Okey bir sonraki sayıdır. */}
          <div className="op-indicator-box">
            <span className="op-indicator-title">GÖSTERGE</span>
            {state.indicator && (
              <div className="op-indicator-tile-frame">
                <OkeyTile tile={state.indicator} indicator={state.indicator} small decorative />
              </div>
            )}
            {okey && (
              <span className="op-okey-caption">Okey {COLOR_TR[okey.color]} {okey.n}</span>
            )}
          </div>

          {/* Deste — 3D Porselen Çekme Destesi */}
          <button
            type="button"
            className={`op-deck-tile-button ${myTurn && !state.mustDiscard && state.pile.length > 0 ? 'is-drawable' : ''}`}
            disabled={!myTurn || state.mustDiscard || state.pile.length === 0}
            onClick={() => onAction({ type: 'drawPile' })}
            title={myTurn && !state.mustDiscard ? 'Desteden taş çek' : myTurn ? 'Önce bir taş at' : undefined}
          >
            <div className="op-deck-3d-stack-layers">
              <span className="op-deck-stack-slab s3" />
              <span className="op-deck-stack-slab s2" />
              <div className="op-deck-tile-card">
                <span className="op-deck-count-num">{state.pile.length}</span>
                <div className="op-tile-dimple mini" />
              </div>
            </div>
            {myTurn && !state.mustDiscard && (
              <span className="op-draw-pulse-hint">ÇEK</span>
            )}
          </button>
        </div>

        {/* ── GÖRSELDEKİ BİREBİR YERE ATILAN 3D TAŞ YIĞINLARI (ÇUHA ÜZERİNDE YATAY DURUŞ) ── */}

        {/* 1. Sol Atılan Taş — Çuha Üzerinde Yatan Doğal 3D Taş Yığını */}
        <div
          className={`op-felt-discard left-pile ${myTurn && !state.mustDiscard && thrown ? 'can-take' : ''}`}
          onClick={() => {
            if (myTurn && !state.mustDiscard && thrown) onAction({ type: 'takeDiscard' });
          }}
          title={myTurn && !state.mustDiscard && thrown ? 'Solundaki taşı almak için tıkla' : undefined}
        >
          <div className="op-felt-pile-container">
            {/* Alt katman dekoratif yatan taşlar (Görseldeki gibi hafif eğik) */}
            <div className="op-felt-pile-base l2" />
            <div className="op-felt-pile-base l1" />
            {thrown ? (
              <div
                className="op-felt-pile-top"
                onPointerDown={(e) => {
                  if (myTurn && !state.mustDiscard) armDrag(thrown.id, 'discard', e);
                }}
              >
                <OkeyTile
                  tile={thrown}
                  indicator={state.indicator}
                  dim={drag?.from === 'discard'}
                  decorative
                />
                {myTurn && !state.mustDiscard && (
                  <span className="op-felt-take-badge">AL</span>
                )}
              </div>
            ) : (
              <div className="op-felt-pile-empty-ghost" />
            )}
          </div>
        </div>

        {/* 2. Sağ Atılan Taş (Benim Taş Atma Yeri) — Çuha Üzerinde Yatan Doğal 3D Taş Yığını */}
        <div
          className={`op-felt-discard right-pile ${myTurn && state.mustDiscard ? 'is-target' : ''}`}
          data-drop="my-discard"
          onClick={() => {
            if (picked && myTurn && state.mustDiscard) throwTile(picked);
          }}
        >
          <div className="op-felt-pile-container">
            {myTurn && state.mustDiscard ? (
              <div className="op-felt-target-zone">
                <span className="op-felt-target-arrow">⬇</span>
                <span className="op-felt-target-title">BURAYA AT</span>
                <span className="op-felt-target-hint">
                  {picked ? 'Atmak için tıkla' : 'Taşını seç'}
                </span>
              </div>
            ) : thrown ? (
              <>
                <div className="op-felt-pile-base r2" />
                <div className="op-felt-pile-base r1" />
                <div className="op-felt-pile-top">
                  <OkeyTile tile={thrown} indicator={state.indicator} decorative />
                </div>
              </>
            ) : (
              <div className="op-felt-pile-empty-ghost" />
            )}
          </div>
        </div>
      </main>

      {/* ── Alt Oyuncu & Ahşap Istaka Bölümü (101 Okey Plus Birebir Istaka) ── */}
      <footer className="op-rack-footer">
        <div className="op-me-bar">
          <div className={`op-me-chip-box ${myTurn ? 'is-turn' : ''}`}>
            <span className="op-me-avatar">👤</span>
            <span className="op-me-chips">🪙 54.241</span>
            <span className="op-me-charm">🌰</span>
          </div>
          <div className={`op-turn-notice ${myTurn ? 'mine' : ''}`}>
            {state.phase !== 'playing'
              ? state.lastText
              : myTurn
                ? mustOpenTaken
                  ? 'Aldığın taşla açmalısın.'
                  : state.mustDiscard
                    ? (picked ? 'Seçili taşı tekrar tıkla ya da sağa at.' : 'Bir taş seç, sonra sağa at.')
                    : 'Desteden çek ya da soldaki taşı al.'
                : `${state.seats[state.turn]?.name || 'Oyuncu'} oynuyor…`}
            {mustOpenTaken && (
              <button type="button" className="op-return-discard" onClick={() => onAction({ type: 'returnDiscard' })}>
                Taşı geri bırak
              </button>
            )}
          </div>
        </div>

        {/* Istaka Montajı: Sol Buton + İki Katlı Ahşap Istaka + Sağ Buton */}
        <div className="op-rack-assembly">
          {/* SOL BUTON: ÇİFT DİZ / ÇİFT AÇ */}
          <button
            type="button"
            className={`op-side-wood-btn left ${canOpenPairs ? 'ready-to-open' : ''}`}
            onClick={() => {
              if (canOpenPairs) openMode('pairs');
              else setSlots(packRack(hand, state.indicator!, 'pairs'));
            }}
          >
            <div className="op-side-btn-icon-pair">
              <span className="op-mini-card">5</span>
              <span className="op-mini-card offset">5</span>
            </div>
            <span className="op-side-btn-text">
              {canOpenPairs ? 'ÇİFT AÇ' : 'ÇİFT DİZ'}
            </span>
          </button>

          {/* İKİ KATLI CİLALI AMBER AHŞAP ISTAKA */}
          <div className={`op-wood-rack-cabinet ${myTurn ? 'mine-turn' : ''} ${picked || drag ? 'is-arranging' : ''}`}>
            <div className="op-rack-metal-cap left" />
            <div className="op-rack-metal-cap right" />

            {/* ÜST KAT RAF (Slot 0 - 12) */}
            <div className="op-rack-tier top-tier">
              <div className="op-rack-tier-wood-bg">
                <span className="op-tier-stamp-logo">101 KULE</span>
              </div>
              <div className="op-rack-tier-slots">
                {slots.slice(0, ROW_SLOTS).map((id, idx) => {
                  const tile = id ? byId.get(id) : null;
                  const isElevated = picked === id;
                  const isDragOver = dragOverSlot === idx;
                  return (
                    <div
                      key={idx}
                      className={`op-rack-slot-box ${tile ? 'is-occupied' : 'is-empty'} ${isElevated ? 'is-elevated' : ''} ${isDragOver ? 'is-drag-over' : ''}`}
                      data-drop="slot"
                      data-slot={idx}
                      onClick={() => handleSlotClick(idx)}
                      title={tile ? 'Seç, yer değiştir veya ikinci tıklamada at' : 'Taşı buraya koy'}
                    >
                      {tile ? (
                        <OkeyTile
                          tile={tile}
                          indicator={state.indicator}
                          selected={isElevated}
                          dim={drag?.from === idx}
                          onPointerDown={(e) => armDrag(tile.id, idx, e)}
                        />
                      ) : (
                        <div className="op-rack-empty-guide" />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* ALT KAT RAF (Slot 13 - 25) */}
            <div className="op-rack-tier bottom-tier">
              <div className="op-rack-tier-wood-bg" />
              <div className="op-rack-tier-slots">
                {slots.slice(ROW_SLOTS, RACK_SLOTS).map((id, relIdx) => {
                  const absIdx = ROW_SLOTS + relIdx;
                  const tile = id ? byId.get(id) : null;
                  const isElevated = picked === id;
                  const isDragOver = dragOverSlot === absIdx;
                  return (
                    <div
                      key={absIdx}
                      className={`op-rack-slot-box ${tile ? 'is-occupied' : 'is-empty'} ${isElevated ? 'is-elevated' : ''} ${isDragOver ? 'is-drag-over' : ''}`}
                      data-drop="slot"
                      data-slot={absIdx}
                      onClick={() => handleSlotClick(absIdx)}
                      title={tile ? 'Seç, yer değiştir veya ikinci tıklamada at' : 'Taşı buraya koy'}
                    >
                      {tile ? (
                        <OkeyTile
                          tile={tile}
                          indicator={state.indicator}
                          selected={isElevated}
                          dim={drag?.from === absIdx}
                          onPointerDown={(e) => armDrag(tile.id, absIdx, e)}
                        />
                      ) : (
                        <div className="op-rack-empty-guide" />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* SAĞ BUTON: SERİ DİZ / SERİ AÇ / İŞLE + EL PUANI ROZETİ */}
          <div className="op-side-btn-group-right">
            <div className={`op-score-badge-mini ${score >= 101 ? 'can-open' : ''}`} title="Elinizdeki Per Puanı (101 olunca seri açılabilir)">
              <span className="op-score-badge-label">PUAN</span>
              <span className="op-score-badge-val">{score}</span>
            </div>

            {myTurn && state.mustDiscard && state.opened[my] && (
              <button
                type="button"
                className="op-side-wood-btn isle-btn"
                onClick={() => onAction({ type: 'autoAttach' })}
                title="Taşları masaya otomatik işle"
              >
                <span className="op-side-btn-text">İŞLE</span>
              </button>
            )}
            <button
              type="button"
              className={`op-side-wood-btn right ${canOpenSeries ? 'ready-to-open' : ''}`}
              onClick={() => {
                if (canOpenSeries) openMode('series');
                else setSlots(packRack(hand, state.indicator!, 'series'));
              }}
            >
              <div className="op-side-btn-icon-series">
                <span className="op-mini-card fan-1">1</span>
                <span className="op-mini-card fan-2">2</span>
                <span className="op-mini-card fan-3">3</span>
              </div>
              <span className="op-side-btn-text">
                {canOpenSeries ? 'SERİ AÇ' : 'SERİ DİZ'}
              </span>
            </button>
          </div>
        </div>
      </footer>

      {/* ── El / Oyun Bitiş Modalı (Asla takılı kalmaz, otomatik ve butonlu) ── */}
      {state.phase === 'finished' && (
        <div className="op-round-end-overlay" role="dialog" aria-modal>
          <div className="op-round-end-modal">
            <div className="op-round-end-trophy">🏆</div>
            <h2 className="op-round-end-title">
              {matchOver(state) ? 'OYUN TAMAMLANDI!' : `${state.handNo}. EL BİTTİ!`}
            </h2>
            <p className="op-round-end-summary">{state.lastText}</p>

            <div className="op-round-end-scores">
              {state.seats.map((seat, i) => {
                const isWinner = state.totals[i] === Math.min(...state.totals);
                return (
                  <div key={i} className={`op-round-end-seat-card ${i === my ? 'is-me' : ''} ${isWinner ? 'is-winner' : ''}`}>
                    <div className="op-round-seat-name">
                      {seat.type === 'bot' ? '🤖 ' : '👤 '}{seat.name}
                      {i === my && <span className="op-me-tag"> (Sen)</span>}
                    </div>
                    <div className="op-round-seat-score">
                      Puan: <b>{state.totals[i]}</b>
                    </div>
                    {isWinner && <span className="op-winner-badge">👑 Lider</span>}
                  </div>
                );
              })}
            </div>

            <div className="op-round-end-actions">
              <button
                type="button"
                className="op-next-hand-btn"
                onClick={() => onAction({ type: 'nextHand' })}
              >
                {state.handNo >= 11 ? '🔄 YENİ OYUN BAŞLAT' : `▶ SONRAKİ ELE GEÇ (${state.handNo + 1}/11)`}
              </button>
              <span className="op-auto-advance-hint">8 saniye içinde otomatik başlayacak…</span>
            </div>
          </div>
        </div>
      )}

      {/* ── Puan Tablosu Modalı ── */}
      {scoreBoard && (
        <div className="op-sheet" role="dialog" aria-modal onClick={(e) => { if (e.target === e.currentTarget) setScoreBoard(false); }}>
          <div className="op-sheet-card">
            <p>101Kule</p>
            <h3>Puan Tablosu</h3>
            <table className="op-score-table">
              <thead>
                <tr>
                  <th>Oyuncu</th>
                  <th>Cezalar / Toplam Puan</th>
                </tr>
              </thead>
              <tbody>
                {state.seats.map((s, i) => (
                  <tr key={i} className={i === my ? 'me' : ''}>
                    <td>{s.type === 'bot' ? '🤖 ' : ''}{s.name}</td>
                    <td className={state.totals[i] < 0 ? 'positive' : ''}>{state.totals[i]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="op-sheet-actions">
              <button type="button" className="op-pill solid" onClick={() => setScoreBoard(false)}>Kapat</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Drag Ghost ── */}
      {drag && dragTile && typeof document !== 'undefined' && createPortal(
        <div
          className="op-drag"
          style={{
            left: drag.x - drag.ox,
            top: drag.y - drag.oy,
            width: drag.w,
            height: drag.h,
          }}
        >
          <OkeyTile tile={dragTile} indicator={state.indicator} ghost />
        </div>,
        document.body,
      )}
    </div>
  );
}
