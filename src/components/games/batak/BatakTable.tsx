'use client';

import { useEffect, useMemo, useState } from 'react';
import { ClassicCard } from './ClassicCard';
import { sfx, unlockAudio } from '@/components/games/blackjack/sound';
import {
  BID_MS, canPass, handOpen, HANDEND_MS, legalCards, minBidFor, partnerOf, rankOf, seatOf, SUIT_NAME, SUIT_SYMBOL, suitOf, TURN_MS,
} from '@/lib/games/batak/engine';
import type { BatakAction, BatakState, Suit } from '@/lib/games/batak/types';

/** Batak kart kodunu (2..As) ortak kart bileşeninin kodlamasına (As..K) çevirir. */
export const toFace = (c: number) => suitOf(c) * 13 + ((rankOf(c) + 1) % 13);
const SPOT = ['bottom', 'left', 'top', 'right'] as const;
const RED = (s: number) => s === 1 || s === 2;

function useNow(now: () => number) {
  const [t, setT] = useState(() => now());
  useEffect(() => {
    const id = window.setInterval(() => setT(now()), 200);
    return () => window.clearInterval(id);
  }, [now]);
  return t;
}

function Back({ n }: { n: number }) {
  return (
    <div className="bt-backs" aria-label={`${n} kart`}>
      {Array.from({ length: Math.min(n, 13) }, (_, i) => <ClassicCard key={i} back />)}
    </div>
  );
}

export function SuitMark({ s, big }: { s: Suit; big?: boolean }) {
  return <span className={`bt-suit ${RED(s) ? 'red' : 'blk'} ${big ? 'big' : ''}`}>{SUIT_SYMBOL[s]}</span>;
}

export function BatakTable({ state, userId, now, onAction, onLeave, onTakeSeat }: {
  state: BatakState;
  userId: string;
  now: () => number;
  onAction: (a: Partial<BatakAction> & { type: string }) => void;
  onLeave: () => void;
  onTakeSeat: (seat: number) => void;
}) {
  const t = useNow(now);
  const myReal = seatOf(state, userId);
  const my = myReal >= 0 ? myReal : 0;
  const seated = myReal >= 0;
  const trump = state.contract?.trump ?? null;
  const [showLog, setShowLog] = useState(false);
  const [showLast, setShowLast] = useState(false);
  const rel = (seat: number) => (seat - my + 4) % 4;
  const team = state.mode === 'team';

  const hand = state.hands[my] ?? [];
  const open = handOpen(hand);
  const myTurn = seated && state.phase === 'playing' && state.turn === my;
  const legal = useMemo(() => (myTurn && open ? new Set(legalCards(state, my)) : new Set<number>()), [state, myTurn, my, open]);

  // Sesler: kart atışı, el kazanma.
  useEffect(() => {
    sfx.card();
  }, [state.trick.length, state.trickNo]);
  useEffect(() => {
    if (state.phase === 'handEnd') {
      const mineDelta = state.log[state.log.length - 1]?.delta[my] ?? 0;
      if (mineDelta > 0) sfx.win(); else sfx.lose();
    }
  }, [state.phase, state.log.length, my]);
  useEffect(() => { if (myTurn || (seated && state.phase === 'bidding' && state.bidTurn === my) || (seated && state.phase === 'trump' && state.contract?.seat === my)) sfx.turn(); }, [myTurn, state.bidTurn, state.phase, seated, my, state.contract?.seat]);

  const turnSeat = state.phase === 'bidding' ? state.bidTurn : state.phase === 'trump' ? (state.contract?.seat ?? -1) : state.phase === 'playing' ? state.turn : -1;
  const total = state.phase === 'playing' ? TURN_MS : BID_MS;
  const timerPct = (seat: number) => {
    if (seat !== turnSeat || !state.deadline) return 0;
    return Math.max(0, Math.min(100, ((state.deadline - t) / total) * 100));
  };

  const act = (a: Partial<BatakAction> & { type: string }) => { unlockAudio(); onAction(a); };
  const bidMin = minBidFor(state);
  const iBid = seated && state.phase === 'bidding' && state.bidTurn === my;
  const iTrump = seated && state.phase === 'trump' && state.contract?.seat === my;
  const sideOf = (seat: number) => (team ? (seat % 2 === 0 ? 'A' : 'B') : '');

  const plate = (seat: number) => {
    const s = state.seats[seat];
    const turn = turnSeat === seat;
    const bid = state.bids[seat];
    const isBidder = state.contract?.seat === seat;
    return (
      <div className={`ok-plate bt-plate ${SPOT[rel(seat)]} ${turn ? 'is-turn' : ''} ${seat === my && seated ? 'me' : ''}`}>
        <span className={`ok-avatar ${s.type === 'bot' ? 'bot' : ''}`}>{s.type === 'bot' ? '⚙' : s.name.slice(0, 1).toUpperCase()}</span>
        <span className="bt-plate-main">
          <b className="ok-plate-name">{s.name}</b>
          <span className="ok-plate-info">
            {team && <em className={`bt-team ${sideOf(seat)}`}>Takım {sideOf(seat)}</em>}
            <span className="ok-plate-score">{state.score[seat]}</span>
            {state.phase !== 'bidding' && state.phase !== 'lobby' && <span className="ok-plate-hand" title="Aldığı el">{state.tricksWon[seat]} el</span>}
            {isBidder && state.contract && <em>İhale {state.contract.bid}{trump !== null ? ` ${SUIT_SYMBOL[trump]}` : ''}</em>}
            {state.dealer === seat && state.phase !== 'lobby' && <em className="d">D</em>}
          </span>
        </span>
        {state.phase === 'bidding' && bid !== null && <span className={`bt-bid ${bid === 0 ? 'pass' : ''}`}>{bid === 0 ? 'PAS' : bid}</span>}
        {s.type === 'bot' && !seated && state.phase !== 'finished' && (
          <button type="button" className="ok-seat-sit" onClick={() => onTakeSeat(seat)}>Yerine geç</button>
        )}
        {turn && <span className="ok-timer"><i className={timerPct(seat) < 25 ? 'urgent' : ''} style={{ width: `${timerPct(seat)}%` }} /></span>}
      </div>
    );
  };

  const last = state.lastTrick;
  const trickCards = state.phase === 'trickEnd' || state.trick.length ? state.trick : [];
  const winnerSeat = state.phase === 'trickEnd' && trump !== null ? (() => {
    let best = state.trick[0];
    for (const x of state.trick.slice(1)) {
      const a = suitOf(x.card), b = suitOf(best.card);
      if (a === b ? rankOf(x.card) > rankOf(best.card) : a === trump) best = x;
    }
    return best.seat;
  })() : -1;

  const sumTeam = (seat: number) => state.score[seat];
  const logRows = state.log;
  const lastLog = logRows[logRows.length - 1];

  return (
    <div className="bt-room" onPointerDown={unlockAudio}>
      <div className="bt-hud-top">
        <div className="bt-chip-info">
          <small>{team ? 'EŞLİ BATAK' : 'TEKLİ BATAK'}</small>
          <b>{state.round}. el / {state.totalRounds}</b>
        </div>
        {state.contract && (
          <div className={`bt-contract ${trump !== null ? 'set' : ''}`}>
            <small>İHALE</small>
            <b>{state.seats[state.contract.seat].name} · {state.contract.bid}</b>
            {trump !== null ? <span className="bt-contract-trump"><SuitMark s={trump} big /><i>KOZ {SUIT_NAME[trump]}</i></span> : <i>Koz seçiliyor…</i>}
          </div>
        )}
        <div className="bt-score">
          {team ? (
            <>
              <div className={`${my % 2 === 0 ? 'mine' : ''}`}><small>Takım A</small><b>{sumTeam(0)}</b></div>
              <div className={`${my % 2 === 1 ? 'mine' : ''}`}><small>Takım B</small><b>{sumTeam(1)}</b></div>
            </>
          ) : (
            [0, 1, 2, 3].map((i) => <div key={i} className={i === my && seated ? 'mine' : ''}><small>{state.seats[i].name.split(' ')[0]}</small><b>{state.score[i]}</b></div>)
          )}
          <button type="button" className="bt-mini-btn" onClick={() => setShowLog(true)}>Yazboz</button>
        </div>
      </div>

      <div className="bt-felt">
        {([0, 1, 2, 3] as const).map((seat) => (
          <div key={seat} className={`bt-seat ${SPOT[rel(seat)]}`}>
            {rel(seat) !== 0 && state.phase !== 'lobby' && <Back n={state.hands[seat]?.length ?? 0} />}
            {plate(seat)}
          </div>
        ))}

        <div className="bt-center">
          {trickCards.map((x) => (
            <div key={x.seat} className={`bt-tc ${SPOT[rel(x.seat)]} ${winnerSeat === x.seat ? 'win' : ''}`}>
              <ClassicCard c={toFace(x.card)} />
            </div>
          ))}
          {state.phase === 'bidding' && <div className="bt-say">{state.seats[state.bidTurn].name} ihale yapıyor…</div>}
          {state.phase === 'trump' && state.contract && <div className="bt-say">{state.seats[state.contract.seat].name} kozu seçiyor…</div>}
          {state.phase === 'trickEnd' && winnerSeat >= 0 && <div className="bt-say win">{state.seats[winnerSeat].name} eli aldı</div>}
        </div>

        {last && (
          <div className="bt-last">
            <button type="button" className="bt-mini-btn" onClick={() => setShowLast((v) => !v)}>Son el</button>
            {showLast && (
              <div className="bt-last-cards">
                {last.cards.map((x) => (
                  <div key={x.seat} className={x.seat === last.winner ? 'w' : ''}><ClassicCard c={toFace(x.card)} /><small>{state.seats[x.seat].name.split(' ')[0]}</small></div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="bt-bottom">
        {iBid && (
          <div className="bt-panel">
            <p>İhale sırası sende. {state.high ? `En yüksek: ${state.seats[state.high.seat].name} · ${state.high.bid}` : 'Henüz ihale yok.'}</p>
            <div className="bt-bids">
              {Array.from({ length: 9 }, (_, i) => i + 5).map((n) => (
                <button key={n} type="button" className="bt-bidbtn" disabled={n < bidMin} onClick={() => act({ type: 'bid', amount: n })}>{n}</button>
              ))}
              <button type="button" className="bt-bidbtn pass" disabled={!canPass(state)} onClick={() => act({ type: 'bid', amount: 0 })}>PAS</button>
            </div>
            {!canPass(state) && <small>Herkes pas geçti; ihale sana kaldı (en az {bidMin}).</small>}
            {!canPass(state) && bidMin === 4 && (
              <div className="bt-bids small"><button type="button" className="bt-bidbtn" onClick={() => act({ type: 'bid', amount: 4 })}>4</button></div>
            )}
          </div>
        )}
        {iTrump && (
          <div className="bt-panel">
            <p>İhaleyi {state.contract?.bid} ile aldın. Kozu seç:</p>
            <div className="bt-trumps">
              {([0, 1, 2, 3] as Suit[]).map((su) => (
                <button key={su} type="button" className={`bt-trumpbtn ${RED(su) ? 'red' : ''}`} onClick={() => act({ type: 'trump', suit: su })}>
                  <span>{SUIT_SYMBOL[su]}</span><small>{SUIT_NAME[su]}</small>
                </button>
              ))}
            </div>
          </div>
        )}
        {!iBid && !iTrump && (
          <div className="bt-status">
            {!seated ? 'Seyirci olarak izliyorsun. Bir botun yerine geçebilirsin.'
              : myTurn ? 'Sıra sende — bir kart seç.'
              : state.phase === 'playing' ? `Sıra ${state.seats[state.turn]?.name ?? ''} oyuncuda.`
              : state.lastText}
            {myTurn && trump !== null && <span className="bt-rulehint">{legal.size === hand.length ? 'Herhangi bir kart' : `${legal.size} kart atılabilir`}</span>}
          </div>
        )}

        <div className="bt-hand" aria-label="Elin">
          {seated && (open ? hand : []).map((c) => {
            const ok = !myTurn || legal.has(c);
            return (
              <button key={c} type="button" className={`bt-c ${myTurn && legal.has(c) ? 'ok' : ''} ${!ok ? 'no' : ''}`} disabled={!myTurn || !legal.has(c)}
                onClick={() => act({ type: 'play', card: c })}>
                <ClassicCard c={toFace(c)} />
              </button>
            );
          })}
          {seated && !open && state.phase !== 'lobby' && hand.length > 0 && <span className="bt-loading">Kartların getiriliyor…</span>}
        </div>
        {seated && <button type="button" className="bt-leave" onClick={onLeave}>Masadan kalk (yerime bot geçsin)</button>}
      </div>

      {showLog && (
        <div className="ok-overlay" role="dialog" aria-modal onClick={() => setShowLog(false)}>
          <div className="ok-modal sheet" onClick={(e) => e.stopPropagation()}>
            <span className="ok-modal-kicker">Yazboz</span>
            <h2>{team ? 'Eşli Batak' : 'Tekli Batak'}</h2>
            <LogTable state={state} my={my} />
            <div className="ok-modal-actions"><button type="button" className="ok-cta ghost" onClick={() => setShowLog(false)}>Kapat</button></div>
          </div>
        </div>
      )}

      {state.phase === 'handEnd' && lastLog && (
        <div className="ok-overlay soft" role="status">
          <div className="ok-modal sheet">
            <span className="ok-modal-kicker">{lastLog.round}. el bitti</span>
            <h2>{lastLog.made ? `${state.seats[lastLog.bidder].name} ihaleyi tuttu` : `${state.seats[lastLog.bidder].name} ihalede battı`}</h2>
            <p>İhale {lastLog.bid} · Koz {SUIT_SYMBOL[lastLog.trump]} {SUIT_NAME[lastLog.trump]}{team ? ` · Takımı ${lastLog.tricks[lastLog.bidder] + lastLog.tricks[partnerOf(lastLog.bidder)]} el aldı` : ` · ${lastLog.tricks[lastLog.bidder]} el aldı`}</p>
            <LogTable state={state} my={my} />
            <div className="ok-timer big"><i className="bt-drain" style={{ animationDuration: `${HANDEND_MS}ms` }} /></div>
          </div>
        </div>
      )}

      {state.phase === 'finished' && (
        <div className="ok-overlay" role="dialog" aria-modal>
          <div className="ok-modal sheet">
            <span className="ok-modal-kicker">Oyun bitti</span>
            <h2>{state.winners.includes(my) && seated ? 'Kazandın! 🏆' : `${state.winners.map((i) => state.seats[i].name).join(' & ')} kazandı`}</h2>
            <LogTable state={state} my={my} />
            <div className="ok-modal-actions">
              {seated && <button type="button" className="ok-cta" onClick={() => act({ type: 'rematch' })}>Rövanş</button>}
              <button type="button" className="ok-cta ghost" onClick={onLeave}>Masalara dön</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function LogTable({ state, my }: { state: BatakState; my: number }) {
  const team = state.mode === 'team';
  const cols = team ? [0, 1] : [0, 1, 2, 3];
  const label = (i: number) => (team ? `Takım ${i === 0 ? 'A' : 'B'}` : state.seats[i].name.split(' ')[0]);
  const delta = (d: number[], i: number) => d[i];
  return (
    <div className="ok-yazboz bt-yazboz" style={{ ['--cols' as string]: cols.length }}>
      <div className="ok-yazboz-row head"><span>El</span>{cols.map((i) => <span key={i} className={i === my % (team ? 2 : 4) ? 'me' : ''}>{label(i)}</span>)}</div>
      {state.log.length === 0 && <div className="ok-yazboz-row"><span className="ok-yazboz-empty">Henüz el bitmedi.</span></div>}
      {state.log.map((l) => (
        <div key={l.round} className="ok-yazboz-row">
          <span title={`İhale ${l.bid} ${SUIT_SYMBOL[l.trump]}`}>{l.round}</span>
          {cols.map((i) => { const d = delta(l.delta, i); return <span key={i} className={d < 0 ? 'ok-fine' : ''}>{d > 0 ? `+${d}` : d}</span>; })}
        </div>
      ))}
      <div className="ok-yazboz-row total"><span>Toplam</span>{cols.map((i) => <span key={i} className={Math.max(...state.score) === state.score[i] ? 'best' : ''}>{state.score[i]}</span>)}</div>
    </div>
  );
}
