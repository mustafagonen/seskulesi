'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { autoMeldGroups, autoOpenGroups, handMeldScore, matchOver, seatOf } from '@/lib/games/kule101/engine';
import { attachToMeld, swapWildInMeld } from '@/lib/games/kule101/melds';
import { moveOnRack, packRack, RACK_SLOTS, syncRack } from '@/lib/games/kule101/rack';
import { okeyFace, type Tile } from '@/lib/games/kule101/tiles';
import type { Kule101Action, Kule101State } from '@/lib/games/kule101/types';
import { KuleTile } from './KuleTile';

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

export function Kule101Table({
  state,
  userId,
  userName,
  onAction,
  onNewTable,
  onDissolve,
}: {
  state: Kule101State;
  userId: string;
  userName: string;
  onAction: (action: Kule101Action) => void;
  onNewTable?: () => void;
  onDissolve?: () => void;
}) {
  const my = Math.max(0, seatOf(state, userId));
  const seated = seatOf(state, userId) >= 0;
  const myTurn = state.phase === 'playing' && state.turn === my && seated;
  const hand = state.hands[my] || [];
  const byId = useMemo(() => new Map(hand.map((t) => [t.id, t])), [hand]);
  const [picked, setPicked] = useState<string | null>(null);
  const [slots, setSlots] = useState<(string | null)[]>(() => Array(RACK_SLOTS).fill(null));
  const [drag, setDrag] = useState<Drag | null>(null);
  const [menu, setMenu] = useState(false);
  const [ask, setAsk] = useState<'end' | 'dissolve' | 'leave' | 'reset' | null>(null);
  const dragRef = useRef<Drag | null>(null);
  dragRef.current = drag;

  const handKey = hand.map((t) => t.id).sort().join(',');
  useEffect(() => {
    setSlots((prev) => syncRack(prev, hand));
  }, [handKey]);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(false);
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [menu]);

  const score = state.indicator ? handMeldScore(state, my) : 0;
  const okey = state.indicator ? okeyFace(state.indicator) : null;
  const over = matchOver(state);
  const viewSeats = [my, (my + 3) % 4, (my + 2) % 4, (my + 1) % 4];

  const startDrag = (tileId: string, from: Drag['from'], e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setDrag({
      tileId,
      from,
      x: e.clientX,
      y: e.clientY,
      ox: e.clientX - rect.left,
      oy: e.clientY - rect.top,
      w: rect.width,
      h: rect.height,
    });
  };

  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => {
      setDrag((d) => d ? { ...d, x: e.clientX, y: e.clientY } : d);
    };
    const up = (e: PointerEvent) => {
      const cur = dragRef.current;
      setDrag(null);
      if (!cur) return;
      const ghost = document.elementFromPoint(e.clientX, e.clientY);
      const zone = ghost?.closest?.('[data-drop]') as HTMLElement | null;
      if (!zone) return;
      const kind = zone.dataset.drop;
      if (kind === 'slot') {
        const to = Number(zone.dataset.slot);
        if (cur.from === 'discard') {
          if (myTurn && !state.mustDiscard) onAction({ type: 'takeDiscard' });
          return;
        }
        if (Number.isFinite(to)) setSlots((prev) => moveOnRack(prev, cur.from as number, to));
        return;
      }
      if (kind === 'discard') {
        if (cur.from === 'discard') return;
        throwTile(cur.tileId);
        return;
      }
      if (kind === 'meld') {
        if (cur.from === 'discard') return;
        dropOnMeld(Number(zone.dataset.owner), zone.dataset.meld || '', cur.tileId);
        return;
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, [drag, hand, my, myTurn, onAction, slots, state.mustDiscard, state.opened]);

  const dropOnMeld = (owner: number, meldId: string, tileId: string) => {
    if (!myTurn || !state.mustDiscard || !state.indicator) return;
    const meld = state.table[owner]?.find((m) => m.id === meldId);
    const tile = byId.get(tileId);
    if (!meld || !tile) return;
    // Okeyin yerine gerçek taşı koyup okeyi almak mümkünse önce onu dene
    if (!attachToMeld(meld, tile, state.indicator) && swapWildInMeld(meld, tile, state.indicator)) {
      onAction({ type: 'swap', meldOwner: owner, meldId, tileId });
      return;
    }
    onAction({ type: 'attach', meldOwner: owner, meldId, tileId });
  };

  const throwTile = (tileId: string) => {
    if (!myTurn || !state.mustDiscard) return;
    onAction({ type: 'discard', tileId });
    setPicked(null);
  };

  const arrange = (mode: 'series' | 'pairs') => {
    if (!state.indicator) return;
    setSlots(packRack(hand, state.indicator, mode));
  };

  const openMode = (mode: 'series' | 'pairs') => {
    const plan = autoOpenGroups(state, my, mode);
    onAction({ type: 'open', groups: plan.groups });
  };

  const layMelds = () => {
    const groups = autoMeldGroups(state, my);
    if (groups.length) onAction({ type: 'meld', groups });
  };

  const dragTile = drag ? (drag.from === 'discard'
    ? state.discard[state.discard.length - 1]
    : byId.get(drag.tileId)) : null;

  const top = state.seats[viewSeats[2]];
  const left = state.seats[viewSeats[3]];
  const right = state.seats[viewSeats[1]];
  const me = state.seats[my];
  const thrown = state.discard[state.discard.length - 1];
  const okeyTile = okey && state.indicator
    ? { id: 'okey-show', fake: false, color: okey.color, n: okey.n }
    : null;
  const leftMelds = [
    ...tagged(state, viewSeats[3]),
    ...tagged(state, my),
  ];
  const rightMelds = [
    ...tagged(state, viewSeats[1]),
    ...tagged(state, viewSeats[2]),
  ];
  const canOpenNow = myTurn && state.mustDiscard && !state.opened[my];

  const throwing = state.phase === 'playing' && state.mustDiscard;
  const traySeat = state.phase === 'playing'
    ? (throwing ? (state.turn + 3) % 4 : state.turn)
    : -1;
  const trayPlace = traySeat < 0 ? 'center' : placeOf(traySeat, my);
  const pocket = trayPlace === 'me' && !throwing ? 'center' : trayPlace;
  const trayName = traySeat >= 0 ? (state.seats[traySeat]?.name || 'Oyuncu') : '';
  const turnLine = state.phase !== 'playing'
    ? state.lastText
    : myTurn
      ? (state.mustDiscard ? `Sıra sende — taşı ${trayName} önüne at` : 'Sıra sende — desteden çek ya da atılanı al')
      : `Sıra ${state.seats[state.turn]?.name || 'oyuncu'} üzerinde`;

  return (
    <div className="k101-table">
      <div className="k101-canvas"><div className="k101-fit">
      <div className="k101-frame">
      <header className="k101-hud">
        <div className="k101-stats">
          <div><em>Puan</em><b>{state.totals[my]}</b></div>
          <div><em>El</em><b>{state.handNo}<small>/11</small></b></div>
        </div>
        <div className="k101-rules">
          <span>Tek</span>
          <span>Katlamasız</span>
          <span>{state.handNo}. El</span>
        </div>
        <div className="k101-hub">
          {state.phase === 'playing' && <TurnClock deadline={state.turnDeadline || 0} bot={state.seats[state.turn]?.type === 'bot'} />}
          {okeyTile && <KuleTile tile={okeyTile} indicator={state.indicator} decorative />}
        </div>
        <div className="k101-toolbar">
          {!seated && state.seats.some((s) => s.type === 'bot') && (
            <button type="button" className="k101-pill solid" onClick={() => onAction({ type: 'sit', name: userName })}>
              Yerine otur
            </button>
          )}
          {state.phase === 'finished' && !over && (
            <button type="button" className="k101-pill solid" onClick={() => onAction({ type: 'nextHand' })}>Sonraki el</button>
          )}
          {over && onNewTable && (
            <button type="button" className="k101-pill solid" onClick={onNewTable}>Yeni masa</button>
          )}
          {seated && state.phase !== 'lobby' && (
            <div className="k101-menu" onPointerDown={(e) => e.stopPropagation()}>
              <button
                type="button"
                className={`k101-icon ${menu ? 'open' : ''}`}
                aria-label="Masa menüsü"
                aria-expanded={menu}
                onClick={() => setMenu((v) => !v)}
              >
                <Dots />
              </button>
              {menu && (
                <div className="k101-pop" role="menu">
                  <p>Masa</p>
                  {!over && state.hostId === userId && (
                    <button type="button" role="menuitem" onClick={() => { setMenu(false); setAsk('end'); }}>
                      Oyunu bitir
                    </button>
                  )}
                  {state.hostId === userId && (
                    <button type="button" role="menuitem" onClick={() => { setMenu(false); setAsk('reset'); }}>
                      Oyunu sıfırla
                    </button>
                  )}
                  {state.hostId !== userId && !over && (
                    <button type="button" role="menuitem" onClick={() => { setMenu(false); setAsk('leave'); }}>
                      Masadan ayrıl
                    </button>
                  )}
                  {onDissolve && (state.hostId === userId || state.phase === 'finished') && (
                    <button type="button" role="menuitem" className="danger" onClick={() => { setMenu(false); setAsk('dissolve'); }}>
                      Masayı dağıt
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      <div className={`k101-felt ${state.phase === 'playing' ? 'is-play' : ''}`}>
        <p className={`k101-turn ${myTurn ? 'mine' : ''}`}>{turnLine}</p>
        <Seat player={left} active={state.phase === 'playing' && state.turn === viewSeats[3]} aim={throwing && traySeat === viewSeats[3]} score={state.totals[viewSeats[3]]} count={state.hands[viewSeats[3]]?.length} place="left" />
        <div className="k101-melds">
          <MeldHalf melds={leftMelds} indicator={state.indicator} />
          <MeldHalf melds={rightMelds} indicator={state.indicator} />
        </div>
        <div className="k101-well">
          <button
            type="button"
            className="k101-tile k101-draw"
            disabled={!myTurn || state.mustDiscard}
            onClick={() => onAction({ type: 'drawPile' })}
          >
            <small>{state.pile.length}</small>
            <b>{state.pile.length}</b>
          </button>
        </div>
        {state.phase === 'playing' && (
          <button
            type="button"
            className={`k101-at to-${pocket} ${myTurn && state.mustDiscard ? 'hot' : ''}`}
            data-drop="discard"
            onClick={() => {
              if (picked) throwTile(picked);
              else if (myTurn && !state.mustDiscard && thrown) onAction({ type: 'takeDiscard' });
            }}
          >
            <em>{myTurn && state.mustDiscard ? 'Buraya at' : myTurn ? 'Al' : 'Atılan'}</em>
            <b>{trayName}</b>
            {thrown ? (
              <KuleTile
                tile={thrown}
                indicator={state.indicator}
                dim={drag?.from === 'discard'}
                onPointerDown={(e) => {
                  if (myTurn && !state.mustDiscard) startDrag(thrown.id, 'discard', e);
                }}
              />
            ) : (
              <span>AT</span>
            )}
          </button>
        )}
        <Seat player={top} active={state.phase === 'playing' && state.turn === viewSeats[2]} aim={throwing && traySeat === viewSeats[2]} score={state.totals[viewSeats[2]]} count={state.hands[viewSeats[2]]?.length} place="across" />
        <Seat player={right} active={state.phase === 'playing' && state.turn === viewSeats[1]} aim={throwing && traySeat === viewSeats[1]} score={state.totals[viewSeats[1]]} count={state.hands[viewSeats[1]]?.length} place="right" />
      </div>

      <section className={`k101-dock ${myTurn ? 'mine' : ''}`}>
        <div className="k101-side-stack">
          {canOpenNow && (
            <button type="button" className="k101-sidebtn slim play" onClick={() => openMode('pairs')}>
              <b>Çift Aç</b>
            </button>
          )}
          <button type="button" className="k101-sidebtn" onClick={() => arrange('pairs')}>
            <i />
            <b>Çift Diz</b>
          </button>
        </div>
        <div className="k101-shelf">
          <div className={`k101-me ${myTurn ? 'live' : ''}`}>
            <span className="k101-avatar">{(me?.name || '?').slice(0, 1)}</span>
            <b>{me?.name || 'Sen'}</b>
            <em className={myTurn ? 'live' : ''}>{score}</em>
          </div>
          {[0, 1].map((row) => (
            <div key={row} className="k101-row">
              {slots.slice(row * 16, row * 16 + 16).map((id, col) => {
                const i = row * 16 + col;
                const tile = id ? byId.get(id) : null;
                return (
                  <div key={i} className="k101-slot" data-drop="slot" data-slot={i}>
                    {tile && (
                      <KuleTile
                        tile={tile}
                        indicator={state.indicator}
                        selected={picked === tile.id}
                        dim={drag?.from === i}
                        onPointerDown={(e) => startDrag(tile.id, i, e)}
                        onClick={() => {
                          if (!myTurn || !state.mustDiscard) return;
                          if (picked === tile.id) throwTile(tile.id);
                          else setPicked(tile.id);
                        }}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        <div className="k101-side-stack">
          {canOpenNow && (
            <button type="button" className="k101-sidebtn slim play" onClick={() => openMode('series')}>
              <b>Seri Aç</b>
            </button>
          )}
          {myTurn && state.mustDiscard && state.opened[my] && (
            <>
              <button type="button" className="k101-sidebtn slim play" onClick={() => onAction({ type: 'autoAttach' })}>
                <b>İşle</b>
              </button>
              <button type="button" className="k101-sidebtn slim play" onClick={layMelds}>
                <b>Per Aç</b>
              </button>
            </>
          )}
          <button type="button" className="k101-sidebtn" onClick={() => arrange('series')}>
            <i />
            <b>Seri Diz</b>
          </button>
        </div>
      </section>
      </div>

      {state.phase === 'finished' && state.result && (
        <div className="k101-sheet" role="dialog" aria-label="El sonucu">
          <div className="k101-sheet-card k101-result">
            <p>{over ? 'Oyun bitti' : `${state.handNo}. el bitti`}</p>
            <h3>
              {state.result.winner !== null
                ? `${state.seats[state.result.winner]?.name} bitirdi${state.result.mult > 1 ? ' · puanlar 2 kat' : ''}`
                : 'Istaka bitti'}
            </h3>
            <ul>
              {state.seats.map((s, i) => (
                <li key={i} className={i === my ? 'me' : ''}>
                  <b>{s.name}</b>
                  <span>{state.result!.add[i] > 0 ? '+' : ''}{state.result!.add[i]}</span>
                  <em>{state.totals[i]}</em>
                </li>
              ))}
            </ul>
            <div className="k101-sheet-actions">
              {!over && seated && (
                <button type="button" className="k101-pill solid" onClick={() => onAction({ type: 'nextHand' })}>Sonraki el</button>
              )}
              {state.hostId === userId && (
                <button type="button" className="k101-pill" onClick={() => setAsk('reset')}>Sıfırla</button>
              )}
              {over && onNewTable && (
                <button type="button" className="k101-pill solid" onClick={onNewTable}>Yeni masa</button>
              )}
            </div>
          </div>
        </div>
      )}

      {ask && (
        <div
          className="k101-sheet"
          role="dialog"
          aria-modal="true"
          onClick={(e) => { if (e.target === e.currentTarget) setAsk(null); }}
        >
          <div className="k101-sheet-card">
            <p>Kule101</p>
            <h3>
              {ask === 'end' ? 'Oyunu bitir' : ask === 'leave' ? 'Masadan ayrıl' : ask === 'reset' ? 'Oyunu sıfırla' : 'Masayı dağıt'}
            </h3>
            <span>
              {ask === 'end'
                ? 'Bu el kapanır ve puanlar yazılır. Masa açık kalır.'
                : ask === 'leave'
                  ? 'Koltuğun bota kalır, oyun devam eder. İstersen sonra bir botun yerine tekrar oturabilirsin.'
                  : ask === 'reset'
                    ? 'Puanlar silinir. Aynı masada 1. el yeniden başlar.'
                    : 'Masa kapanır. Odadaki herkes listeye döner.'}
            </span>
            <div className="k101-sheet-actions">
              <button type="button" className="k101-pill" onClick={() => setAsk(null)}>Vazgeç</button>
              <button
                type="button"
                className={`k101-pill ${ask === 'dissolve' ? 'danger' : 'solid'}`}
                onClick={() => {
                  const next = ask;
                  setAsk(null);
                  if (next === 'end') onAction({ type: 'endMatch' });
                  else if (next === 'reset') onAction({ type: 'reset' });
                  else if (next === 'leave') {
                    onAction({ type: 'leave', userId });
                    onNewTable?.();
                  } else onDissolve?.();
                }}
              >
                {ask === 'end' ? 'Bitir' : ask === 'leave' ? 'Ayrıl' : ask === 'reset' ? 'Sıfırla' : 'Dağıt'}
              </button>
            </div>
          </div>
        </div>
      )}

      {drag && dragTile && typeof document !== 'undefined' && createPortal(
        <div className="k101-drag" style={{ left: drag.x - drag.ox, top: drag.y - drag.oy, width: drag.w, height: drag.h }}>
          <KuleTile tile={dragTile} indicator={state.indicator} ghost />
        </div>,
        document.body,
      )}
      </div></div>
    </div>
  );
}

function Dots() {
  return (
    <svg viewBox="0 0 24 24" width="1.15em" height="1.15em" aria-hidden>
      <path d="M5 7h14M5 12h14M5 17h14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

function TurnClock({ deadline, bot }: { deadline: number; bot: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  const fallback = useRef(Date.now() + (bot ? 5000 : 20000));
  useEffect(() => {
    fallback.current = Date.now() + (bot ? 5000 : 20000);
    const id = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(id);
  }, [bot, deadline]);
  const end = deadline > 0 ? deadline : fallback.current;
  const left = Math.max(0, Math.ceil((end - now) / 1000));
  return <div className={`k101-clock ${left <= 5 ? 'low' : ''}`}>{left}</div>;
}

function tagged(state: Kule101State, seat: number) {
  return state.table[seat].map((meld) => ({ ...meld, owner: seat }));
}

function placeOf(seat: number, my: number): 'me' | 'left' | 'right' | 'across' {
  const rel = (seat - my + 4) % 4;
  if (rel === 1) return 'left';
  if (rel === 2) return 'across';
  if (rel === 3) return 'right';
  return 'me';
}

function Seat({
  player, active, aim, score, count, place,
}: {
  player?: { name: string };
  active: boolean;
  aim?: boolean;
  score: number;
  count?: number;
  place: 'left' | 'right' | 'across';
}) {
  const name = player?.name || '—';
  return (
    <div className={`k101-seat ${place} ${active ? 'live' : ''} ${aim ? 'aim' : ''}`}>
      <span>{name.slice(0, 1)}</span>
      <div>
        <b>{name}</b>
        <em>{score}{typeof count === 'number' ? ` · ${count} taş` : ''}</em>
      </div>
      {active && <i>Sıra</i>}
    </div>
  );
}

function MeldHalf({
  melds, indicator,
}: {
  melds: { id: string; owner: number; tiles: Tile[] }[];
  indicator: Tile | null;
}) {
  return (
    <div className="k101-half">
      {melds.map((meld) => (
        <div key={meld.id} className="k101-meld" data-drop="meld" data-owner={meld.owner} data-meld={meld.id}>
          {meld.tiles.map((t, i) => (
            <KuleTile key={`${meld.id}-${t.id}-${i}`} tile={t} indicator={indicator} small />
          ))}
        </div>
      ))}
    </div>
  );
}
